import { describe, expect, it } from 'vitest';
import { SpectrumAnalyzer } from '../../src/audio/fft';
import { ChromaFilterbank, l2Normalize } from '../../src/audio/chroma';
import { addTone, SR } from '../fixtures/synth';

function chromaOf(notes: number[]): Float32Array {
  const n = 8192;
  const buf = new Float32Array(n);
  for (const m of notes) addTone(buf, SR, m, 0, n / SR);
  const mag = new SpectrumAnalyzer(n).magnitude(buf);
  return l2Normalize(new ChromaFilterbank({ sampleRate: SR, fftSize: n }).compute(mag));
}

const top = (c: Float32Array, k: number) =>
  Array.from(c)
    .map((v, i) => [v, i] as const)
    .sort((a, b) => b[0] - a[0])
    .slice(0, k)
    .map(([, i]) => i)
    .sort((a, b) => a - b);

describe('chroma', () => {
  it('single A4 peaks at pitch class A', () => {
    expect(top(chromaOf([69]), 1)).toEqual([9]);
  });

  it('C major triad peaks at C, E, G', () => {
    expect(top(chromaOf([60, 64, 67]), 3)).toEqual([0, 4, 7]);
  });

  it('A minor triad peaks at A, C, E', () => {
    expect(top(chromaOf([57, 60, 64]), 3)).toEqual([0, 4, 9]);
  });
});
