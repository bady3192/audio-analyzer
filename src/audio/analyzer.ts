import { SpectrumAnalyzer, rms } from './fft';
import { ChromaFilterbank, l2Normalize } from './chroma';
import { buildVocabulary, scoreChroma, softmax, silenceFromRms, EMISSION_BETA } from './chords';
import { viterbi } from './hmm';
import { chordHistogram, estimateKeyCombined, type KeyResult } from './key';
import { OnsetDetector, estimateTempo, type TempoResult } from './bpm';
import { framesToSegments, mergeShortSegments, type Segment } from './segments';

export interface AnalysisOptions {
  /** Add beta 7 / m7 / dim chords. */
  includeBeta?: boolean;
  /** HMM self-transition probability (higher = fewer chord changes). */
  selfProb?: number;
  /** Segments shorter than this are merged into neighbours (s). */
  minSegment?: number;
}

export interface AnalysisResult {
  duration: number;
  sampleRate: number;
  segments: Segment[];
  key: KeyResult | null;
  tempo: TempoResult | null;
  /** Mean (normalized) chroma over the whole file, for display. */
  meanChroma: number[];
}

export type ProgressFn = (fraction: number) => void;

export class AnalysisCancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

export const nextPow2 = (x: number): number => Math.pow(2, Math.ceil(Math.log2(Math.max(2, x))));

/**
 * Offline analysis of a mono signal. Pure function of its input (no Web Audio), so it runs
 * the same in a Worker, in Node tests, and on the main thread.
 */
export function analyzeSamples(
  samples: Float32Array,
  sampleRate: number,
  options: AnalysisOptions = {},
  onProgress?: ProgressFn,
  isCancelled?: () => boolean,
): AnalysisResult {
  const vocab = buildVocabulary(options.includeBeta ?? false);
  const labels = vocab.map((c) => c.label);
  const K = vocab.length;
  const duration = samples.length / sampleRate;

  // ---- Pass 1: chroma + chord scores (long window for frequency resolution) ----
  const fftSize = nextPow2(sampleRate * 0.35);
  const hop = fftSize / 4;
  const spec = new SpectrumAnalyzer(fftSize);
  const bank = new ChromaFilterbank({ sampleRate, fftSize });
  const nFrames = Math.max(1, Math.ceil(samples.length / hop));
  const chromas: Float32Array[] = new Array(nFrames);
  const silence = new Float32Array(nFrames);
  const mag = new Float32Array(fftSize / 2 + 1);
  const chromaSum = new Float64Array(12);
  const raw = new Float32Array(12);
  const progressEvery = Math.max(1, Math.floor(nFrames / 50));

  for (let t = 0; t < nFrames; t++) {
    const offset = t * hop + hop / 2 - fftSize / 2;
    spec.magnitude(samples, offset, mag);
    bank.compute(mag, raw);
    const level = rms(samples, Math.max(0, offset), fftSize);
    silence[t] = silenceFromRms(level);
    chromas[t] = l2Normalize(raw);
    if (silence[t] < 1) {
      const w = 1 - silence[t];
      for (let i = 0; i < 12; i++) chromaSum[i] += chromas[t][i] * w;
    }
    if (t % progressEvery === 0) {
      if (isCancelled?.()) throw new AnalysisCancelled();
      onProgress?.((t / nFrames) * 0.6);
    }
  }

  // Temporal smoothing of chroma (centered 3-frame mean).
  const smoothed: Float32Array[] = new Array(nFrames);
  for (let t = 0; t < nFrames; t++) {
    const s = new Float32Array(12);
    let n = 0;
    for (let d = -1; d <= 1; d++) {
      const u = t + d;
      if (u < 0 || u >= nFrames) continue;
      for (let i = 0; i < 12; i++) s[i] += chromas[u][i];
      n++;
    }
    for (let i = 0; i < 12; i++) s[i] /= n;
    smoothed[t] = s;
  }

  const logEm: Float32Array[] = new Array(nFrames);
  const posteriors: Float32Array[] = new Array(nFrames);
  const scores = new Float32Array(K);
  for (let t = 0; t < nFrames; t++) {
    scoreChroma(smoothed[t], vocab, silence[t], scores);
    const le = new Float32Array(K);
    for (let i = 0; i < K; i++) le[i] = EMISSION_BETA * scores[i];
    logEm[t] = le;
    posteriors[t] = softmax(scores, EMISSION_BETA);
  }
  if (isCancelled?.()) throw new AnalysisCancelled();
  onProgress?.(0.65);

  const path = viterbi(logEm, options.selfProb ?? 0.92);
  const frameLabels: string[] = new Array(nFrames);
  const frameConf = new Float32Array(nFrames);
  const times = new Float32Array(nFrames);
  for (let t = 0; t < nFrames; t++) {
    frameLabels[t] = labels[path[t]];
    frameConf[t] = posteriors[t][path[t]];
    times[t] = (t * hop) / sampleRate;
  }
  let segments = framesToSegments(frameLabels, frameConf, times, hop / sampleRate);
  segments = mergeShortSegments(segments, options.minSegment ?? 0.3);
  if (segments.length > 0) segments[segments.length - 1].end = Math.round(duration * 1000) / 1000;
  onProgress?.(0.7);

  // ---- Pass 2: onset envelope (short window, fine time resolution) for tempo ----
  const onsetFft = nextPow2(sampleRate * 0.046);
  const onsetHop = onsetFft / 4;
  const onsetSpec = new SpectrumAnalyzer(onsetFft);
  const onsetMag = new Float32Array(onsetFft / 2 + 1);
  const detector = new OnsetDetector();
  const nOnset = Math.max(0, Math.floor((samples.length - onsetFft) / onsetHop) + 1);
  const env = new Float32Array(nOnset);
  const onsetProgressEvery = Math.max(1, Math.floor(nOnset / 25));
  for (let t = 0; t < nOnset; t++) {
    onsetSpec.magnitude(samples, t * onsetHop, onsetMag);
    env[t] = detector.push(onsetMag);
    if (t % onsetProgressEvery === 0) {
      if (isCancelled?.()) throw new AnalysisCancelled();
      onProgress?.(0.7 + (t / Math.max(1, nOnset)) * 0.28);
    }
  }
  const tempo = estimateTempo(env, sampleRate / onsetHop);

  const key = estimateKeyCombined(chromaSum, chordHistogram(segments, vocab));
  let total = 0;
  for (let i = 0; i < 12; i++) total += chromaSum[i];
  const meanChroma = Array.from(chromaSum, (v) => (total > 0 ? v / total : 0));
  onProgress?.(1);

  return { duration, sampleRate, segments, key, tempo, meanChroma };
}
