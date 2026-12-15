/**
 * Chroma (pitch-class profile) from an FFT magnitude spectrum using an approximate
 * constant-Q filterbank: one channel per equal-tempered semitone (MIDI pitch),
 * each channel takes the max magnitude of FFT bins inside its ±½-semitone band,
 * or interpolates the spectrum at the centre frequency when the band is narrower
 * than one FFT bin. Semitone channels are log-compressed and folded into 12 classes.
 */
export interface ChromaOptions {
  sampleRate: number;
  fftSize: number;
  /** Lowest MIDI note included (default 40 ≈ E2, 82 Hz). */
  minMidi?: number;
  /** Highest MIDI note included (default 96 ≈ C7, 2093 Hz). */
  maxMidi?: number;
  /** Reference tuning for A4, Hz. */
  tuningHz?: number;
  /** Log compression factor: log(1 + gamma * x). */
  gamma?: number;
}

interface SemitoneChannel {
  pitchClass: number;
  /** FFT bins within the band (may be empty). */
  bins: number[];
  /** Fallback interpolation: bin index and fractional part. */
  interpBin: number;
  interpFrac: number;
}

export const midiToHz = (midi: number, tuningHz = 440): number => tuningHz * Math.pow(2, (midi - 69) / 12);

export class ChromaFilterbank {
  readonly options: Required<ChromaOptions>;
  private readonly channels: SemitoneChannel[] = [];

  constructor(options: ChromaOptions) {
    this.options = {
      minMidi: 40,
      maxMidi: 96,
      tuningHz: 440,
      gamma: 100,
      ...options,
    };
    const { sampleRate, fftSize, minMidi, maxMidi, tuningHz } = this.options;
    const binHz = sampleRate / fftSize;
    const nyquistBin = fftSize / 2;
    for (let m = minMidi; m <= maxMidi; m++) {
      const fc = midiToHz(m, tuningHz);
      if (fc >= sampleRate / 2) break;
      const lo = midiToHz(m - 0.5, tuningHz);
      const hi = midiToHz(m + 0.5, tuningHz);
      const bins: number[] = [];
      for (let k = Math.ceil(lo / binHz); k <= Math.floor(hi / binHz) && k <= nyquistBin; k++) {
        if (k > 0) bins.push(k);
      }
      const exact = fc / binHz;
      this.channels.push({
        pitchClass: ((m % 12) + 12) % 12,
        bins,
        interpBin: Math.floor(exact),
        interpFrac: exact - Math.floor(exact),
      });
    }
  }

  /** Fills and returns a 12-element chroma vector (unnormalized, non-negative). */
  compute(mag: Float32Array, out: Float32Array = new Float32Array(12)): Float32Array {
    out.fill(0);
    const gamma = this.options.gamma;
    for (const ch of this.channels) {
      let v = 0;
      if (ch.bins.length > 0) {
        for (const k of ch.bins) if (mag[k] > v) v = mag[k];
      } else {
        const k = ch.interpBin;
        const a = mag[k] ?? 0;
        const b = mag[k + 1] ?? 0;
        v = a + (b - a) * ch.interpFrac;
      }
      out[ch.pitchClass] += Math.log1p(gamma * v);
    }
    return out;
  }
}

export function l2Normalize(v: Float32Array, out: Float32Array = new Float32Array(v.length)): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  const n = Math.sqrt(s);
  for (let i = 0; i < v.length; i++) out[i] = n > 1e-12 ? v[i] / n : 0;
  return out;
}

/** Spectral flatness of a chroma vector in [0, 1]: 1 = flat (noise-like), 0 = peaky. */
export function chromaFlatness(chroma: Float32Array): number {
  let logSum = 0;
  let sum = 0;
  for (let i = 0; i < chroma.length; i++) {
    const x = chroma[i] + 1e-9;
    logSum += Math.log(x);
    sum += x;
  }
  const geo = Math.exp(logSum / chroma.length);
  const arith = sum / chroma.length;
  return arith > 0 ? geo / arith : 1;
}
