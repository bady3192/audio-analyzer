/**
 * Iterative radix-2 Cooley–Tukey FFT (in place, complex input split into re/im arrays).
 * Own implementation; twiddle factors and bit-reversal table are precomputed per size.
 */
export class FFT {
  readonly size: number;
  private readonly cosTable: Float64Array;
  private readonly sinTable: Float64Array;
  private readonly rev: Uint32Array;

  constructor(size: number) {
    if (size < 2 || (size & (size - 1)) !== 0) {
      throw new Error(`FFT size must be a power of two, got ${size}`);
    }
    this.size = size;
    const half = size >> 1;
    this.cosTable = new Float64Array(half);
    this.sinTable = new Float64Array(half);
    for (let i = 0; i < half; i++) {
      this.cosTable[i] = Math.cos((2 * Math.PI * i) / size);
      this.sinTable[i] = Math.sin((2 * Math.PI * i) / size);
    }
    const bits = Math.log2(size);
    this.rev = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }

  /** In-place forward transform. */
  forward(re: Float64Array | Float32Array, im: Float64Array | Float32Array): void {
    const n = this.size;
    const rev = this.rev;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i];
        re[i] = re[j];
        re[j] = t;
        t = im[i];
        im[i] = im[j];
        im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const halfLen = len >> 1;
      const step = n / len;
      for (let start = 0; start < n; start += len) {
        for (let k = 0; k < halfLen; k++) {
          const wr = this.cosTable[k * step];
          const wi = -this.sinTable[k * step];
          const a = start + k;
          const b = a + halfLen;
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
  }
}

export function hannWindow(n: number): Float32Array {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

/**
 * Windowed magnitude spectrum of a real frame. Returns size/2 + 1 bins.
 * Reuses internal buffers, so one SpectrumAnalyzer per thread/stream.
 */
export class SpectrumAnalyzer {
  readonly fftSize: number;
  private readonly fft: FFT;
  private readonly window: Float32Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly windowSum: number;

  constructor(fftSize: number) {
    this.fftSize = fftSize;
    this.fft = new FFT(fftSize);
    this.window = hannWindow(fftSize);
    this.re = new Float64Array(fftSize);
    this.im = new Float64Array(fftSize);
    let s = 0;
    for (let i = 0; i < fftSize; i++) s += this.window[i];
    this.windowSum = s;
  }

  /**
   * @param frame samples; if shorter than fftSize it is zero-padded, `offset` selects a start index.
   * @param out optional output buffer (length fftSize/2 + 1)
   */
  magnitude(frame: Float32Array, offset = 0, out?: Float32Array): Float32Array {
    const n = this.fftSize;
    const result = out ?? new Float32Array(n / 2 + 1);
    for (let i = 0; i < n; i++) {
      const idx = offset + i;
      const x = idx >= 0 && idx < frame.length ? frame[idx] : 0;
      this.re[i] = x * this.window[i];
      this.im[i] = 0;
    }
    this.fft.forward(this.re, this.im);
    // Scale so that a full-scale sine gives magnitude ~1.
    const scale = 2 / this.windowSum;
    for (let k = 0; k <= n / 2; k++) {
      result[k] = Math.hypot(this.re[k], this.im[k]) * scale;
    }
    return result;
  }
}

export function rms(frame: Float32Array, offset = 0, length = frame.length - offset): number {
  let s = 0;
  const end = Math.min(frame.length, offset + length);
  const start = Math.max(0, offset);
  for (let i = start; i < end; i++) s += frame[i] * frame[i];
  const n = end - start;
  return n > 0 ? Math.sqrt(s / n) : 0;
}
