import { describe, expect, it } from 'vitest';
import { FFT, SpectrumAnalyzer } from '../../src/audio/fft';

describe('FFT', () => {
  it('rejects non power-of-two sizes', () => {
    expect(() => new FFT(1000)).toThrow();
  });

  it('matches a naive DFT', () => {
    const n = 64;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin(i * 0.3) + 0.5 * Math.cos(i * 1.7);
    const refRe: number[] = [];
    const refIm: number[] = [];
    for (let k = 0; k < n; k++) {
      let sr = 0;
      let si = 0;
      for (let t = 0; t < n; t++) {
        sr += re[t] * Math.cos((-2 * Math.PI * k * t) / n);
        si += re[t] * Math.sin((-2 * Math.PI * k * t) / n);
      }
      refRe.push(sr);
      refIm.push(si);
    }
    new FFT(n).forward(re, im);
    for (let k = 0; k < n; k++) {
      expect(re[k]).toBeCloseTo(refRe[k], 6);
      expect(im[k]).toBeCloseTo(refIm[k], 6);
    }
  });

  it('puts a sine peak in the right bin with ~unit amplitude', () => {
    const sr = 8000;
    const n = 1024;
    const bin = 100;
    const f = (bin * sr) / n;
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * f * i) / sr);
    const mag = new SpectrumAnalyzer(n).magnitude(x);
    let arg = 0;
    for (let k = 1; k < mag.length; k++) if (mag[k] > mag[arg]) arg = k;
    expect(arg).toBe(bin);
    expect(mag[bin]).toBeGreaterThan(0.9);
    expect(mag[bin]).toBeLessThan(1.1);
  });
});
