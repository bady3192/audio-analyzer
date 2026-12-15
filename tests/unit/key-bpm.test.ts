import { describe, expect, it } from 'vitest';
import { estimateKey, KK_MAJOR } from '../../src/audio/key';
import { estimateTempo } from '../../src/audio/bpm';
import { analyzeSamples } from '../../src/audio/analyzer';
import { chordProgression, clickTrack, SR } from '../fixtures/synth';

describe('key estimation', () => {
  it('returns the tonic of a rotated major profile', () => {
    const pcp = new Array(12);
    for (let i = 0; i < 12; i++) pcp[(i + 7) % 12] = KK_MAJOR[i]; // G major
    expect(estimateKey(pcp)?.label).toBe('G major');
  });

  it('detects C major from a diatonic progression', () => {
    const res = analyzeSamples(chordProgression(['C', 'F', 'G', 'C', 'Am', 'Dm', 'G', 'C'], 1.5), SR);
    expect(res.key?.label).toBe('C major');
  });

  it('detects A minor from a minor progression', () => {
    const res = analyzeSamples(chordProgression(['Am', 'Dm', 'E', 'Am', 'Am', 'Dm', 'E', 'Am'], 1.5), SR);
    expect(res.key?.label).toBe('A minor');
  });

  it('returns null for an empty profile', () => {
    expect(estimateKey(new Array(12).fill(0))).toBeNull();
  });
});

describe('tempo estimation', () => {
  for (const bpm of [90, 120, 140]) {
    it(`finds ~${bpm} BPM in a click track`, () => {
      const res = analyzeSamples(clickTrack(bpm, 20), SR);
      expect(res.tempo).not.toBeNull();
      expect(Math.abs(res.tempo!.bpm - bpm)).toBeLessThan(3);
    });
  }

  it('flags short input as approximate', () => {
    const fr = 50;
    const env = new Float32Array(fr * 4);
    for (let i = 0; i < env.length; i += 25) env[i] = 1;
    const t = estimateTempo(env, fr);
    expect(t?.approx).toBe(true);
  });
});
