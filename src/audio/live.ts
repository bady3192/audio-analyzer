import { SpectrumAnalyzer, rms } from './fft';
import { ChromaFilterbank, l2Normalize } from './chroma';
import { buildVocabulary, scoreChroma, softmax, silenceFromRms, EMISSION_BETA, type ChordDef } from './chords';
import { OnlineViterbi } from './hmm';
import { OnsetDetector, estimateTempo, type TempoResult } from './bpm';
import { estimateKey, type KeyResult } from './key';

export interface LiveOptions {
  includeBeta?: boolean;
  /** Exponential smoothing of chroma between frames (0 = none, 0.9 = heavy). */
  chromaSmoothing?: number;
  selfProb?: number;
  /** Seconds of onset history kept for tempo estimation. */
  tempoWindow?: number;
}

export interface LiveFrameResult {
  chord: string;
  confidence: number;
  rms: number;
  chroma: Float32Array;
}

/** Frame size for live analysis: ~85 ms at 44.1/48 kHz gives usable chroma down to ~E2. */
export function liveFrameSize(sampleRate: number): number {
  return sampleRate > 32000 ? 4096 : 2048;
}

export function liveHopSize(sampleRate: number): number {
  return sampleRate > 32000 ? 1024 : 512;
}

/**
 * Real-time chord tracker. Feed it fixed-size frames (from the AudioWorklet) at a fixed hop.
 * Pure computation, so it can be unit-tested without Web Audio.
 */
export class LiveChordTracker {
  readonly vocab: ChordDef[];
  readonly frameRate: number;
  private readonly spec: SpectrumAnalyzer;
  private readonly bank: ChromaFilterbank;
  private readonly hmm: OnlineViterbi;
  private readonly onset = new OnsetDetector();
  private readonly mag: Float32Array;
  private readonly raw = new Float32Array(12);
  private readonly smooth = new Float32Array(12);
  private readonly scores: Float32Array;
  private readonly logEm: Float32Array;
  private readonly chromaSum = new Float64Array(12);
  private readonly envelope: Float32Array;
  private envPos = 0;
  private envCount = 0;
  private readonly alpha: number;

  constructor(
    readonly sampleRate: number,
    readonly frameSize: number,
    readonly hopSize: number,
    options: LiveOptions = {},
  ) {
    this.vocab = buildVocabulary(options.includeBeta ?? false);
    this.spec = new SpectrumAnalyzer(frameSize);
    this.bank = new ChromaFilterbank({ sampleRate, fftSize: frameSize, minMidi: 45 });
    this.hmm = new OnlineViterbi(this.vocab.length, options.selfProb ?? 0.85);
    this.mag = new Float32Array(frameSize / 2 + 1);
    this.scores = new Float32Array(this.vocab.length);
    this.logEm = new Float32Array(this.vocab.length);
    this.alpha = options.chromaSmoothing ?? 0.6;
    this.frameRate = sampleRate / hopSize;
    this.envelope = new Float32Array(Math.ceil((options.tempoWindow ?? 20) * this.frameRate));
  }

  reset(): void {
    this.hmm.reset();
    this.onset.reset();
    this.smooth.fill(0);
    this.chromaSum.fill(0);
    this.envelope.fill(0);
    this.envPos = 0;
    this.envCount = 0;
  }

  process(frame: Float32Array): LiveFrameResult {
    const level = rms(frame);
    this.spec.magnitude(frame, 0, this.mag);
    const flux = this.onset.push(this.mag);
    this.envelope[this.envPos] = flux;
    this.envPos = (this.envPos + 1) % this.envelope.length;
    this.envCount = Math.min(this.envCount + 1, this.envelope.length);

    this.bank.compute(this.mag, this.raw);
    l2Normalize(this.raw, this.raw);
    const a = this.alpha;
    for (let i = 0; i < 12; i++) this.smooth[i] = a * this.smooth[i] + (1 - a) * this.raw[i];

    const silence = silenceFromRms(level);
    if (silence < 1) {
      for (let i = 0; i < 12; i++) this.chromaSum[i] += this.raw[i] * (1 - silence);
    }
    scoreChroma(this.smooth, this.vocab, silence, this.scores);
    for (let i = 0; i < this.scores.length; i++) this.logEm[i] = EMISSION_BETA * this.scores[i];
    const idx = this.hmm.step(this.logEm);
    const post = softmax(this.scores, EMISSION_BETA);
    return { chord: this.vocab[idx].label, confidence: post[idx], rms: level, chroma: Float32Array.from(this.smooth) };
  }

  key(): KeyResult | null {
    return estimateKey(this.chromaSum);
  }

  tempo(): TempoResult | null {
    const n = this.envCount;
    const env = new Float32Array(n);
    const start = (this.envPos - n + this.envelope.length) % this.envelope.length;
    for (let i = 0; i < n; i++) env[i] = this.envelope[(start + i) % this.envelope.length];
    return estimateTempo(env, this.frameRate);
  }
}
