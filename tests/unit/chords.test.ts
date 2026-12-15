import { describe, expect, it } from 'vitest';
import { buildVocabulary, scoreChroma, cosineSimilarity } from '../../src/audio/chords';
import { viterbi } from '../../src/audio/hmm';
import { analyzeSamples } from '../../src/audio/analyzer';
import { chordProgression, SR } from '../fixtures/synth';

describe('chord templates', () => {
  it('has N + 24 triads by default and adds 36 beta chords on request', () => {
    expect(buildVocabulary()).toHaveLength(25);
    const ext = buildVocabulary(true);
    expect(ext).toHaveLength(61);
    expect(ext.filter((c) => c.beta).map((c) => c.label)).toContain('G7');
  });

  it('a pure template scores highest for its own chord', () => {
    const vocab = buildVocabulary();
    for (const c of vocab.slice(1)) {
      const s = scoreChroma(c.template, vocab, 0);
      let arg = 0;
      for (let i = 1; i < s.length; i++) if (s[i] > s[arg]) arg = i;
      expect(vocab[arg].label).toBe(c.label);
    }
  });

  it('cosine similarity of identical vectors is 1', () => {
    const v = Float32Array.from([1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0]);
    expect(cosineSimilarity(v, v)).toBeCloseTo(1, 6);
  });

  it('silence maps to N', () => {
    const vocab = buildVocabulary();
    const s = scoreChroma(new Float32Array(12), vocab, 1);
    expect(s[0]).toBe(1);
  });
});

describe('viterbi', () => {
  it('smooths an isolated outlier frame', () => {
    const K = 3;
    const em = (i: number, strength = 5) => {
      const e = new Float32Array(K).fill(0);
      e[i] = strength;
      return e;
    };
    const obs = [em(0), em(0), em(0), em(1, 1), em(0), em(0), em(2), em(2), em(2), em(2)];
    expect(Array.from(viterbi(obs, 0.95))).toEqual([0, 0, 0, 0, 0, 0, 2, 2, 2, 2]);
  });
});

describe('offline analysis', () => {
  it('recognizes a I–V–vi–IV progression in C', () => {
    const prog = ['C', 'G', 'Am', 'F'];
    const audio = chordProgression(prog, 2);
    const res = analyzeSamples(audio, SR);
    const chordAt = (t: number) => res.segments.find((s) => s.start <= t && t < s.end)?.chord;
    expect([1, 3, 5, 7].map(chordAt)).toEqual(prog);
    for (const s of res.segments) {
      expect(s.confidence).toBeGreaterThanOrEqual(0);
      expect(s.confidence).toBeLessThanOrEqual(1);
    }
    expect(res.segments[res.segments.length - 1].end).toBeCloseTo(8, 1);
  });

  it('reports progress monotonically up to 1', () => {
    const seen: number[] = [];
    analyzeSamples(chordProgression(['C', 'F'], 1), SR, {}, (p) => seen.push(p));
    expect(seen.at(-1)).toBe(1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
  });

  it('can be cancelled', () => {
    expect(() => analyzeSamples(chordProgression(['C', 'F'], 2), SR, {}, undefined, () => true)).toThrow('cancelled');
  });
});
