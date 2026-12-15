import { chromaFlatness } from './chroma';

export const PITCH_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export type ChordQuality = 'maj' | 'min' | '7' | 'm7' | 'dim' | 'none';

export interface ChordDef {
  label: string;
  root: number; // pitch class 0..11, -1 for "no chord"
  quality: ChordQuality;
  /** Extended (non-triad) chords are experimental. */
  beta: boolean;
  /** Unit-length template, empty for "no chord". */
  template: Float32Array;
}

export const NO_CHORD = 'N';

const INTERVALS: Record<Exclude<ChordQuality, 'none'>, number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  dim: [0, 3, 6],
};

const SUFFIX: Record<Exclude<ChordQuality, 'none'>, string> = {
  maj: '',
  min: 'm',
  '7': '7',
  m7: 'm7',
  dim: 'dim',
};

function makeTemplate(root: number, intervals: number[]): Float32Array {
  const t = new Float32Array(12);
  for (const iv of intervals) t[(root + iv) % 12] = 1;
  // Slight root emphasis helps disambiguate relative major/minor (e.g. C vs Am7).
  t[root] = 1.15;
  let s = 0;
  for (let i = 0; i < 12; i++) s += t[i] * t[i];
  const n = Math.sqrt(s);
  for (let i = 0; i < 12; i++) t[i] /= n;
  return t;
}

/**
 * Chord vocabulary: index 0 is "N" (no chord), then 12 major + 12 minor triads,
 * then (optionally, beta) 7, m7 and dim chords.
 */
export function buildVocabulary(includeBeta = false): ChordDef[] {
  const vocab: ChordDef[] = [
    { label: NO_CHORD, root: -1, quality: 'none', beta: false, template: new Float32Array(12) },
  ];
  const qualities: Exclude<ChordQuality, 'none'>[] = includeBeta ? ['maj', 'min', '7', 'm7', 'dim'] : ['maj', 'min'];
  for (const q of qualities) {
    for (let r = 0; r < 12; r++) {
      vocab.push({
        label: PITCH_NAMES[r] + SUFFIX[q],
        root: r,
        quality: q,
        beta: q !== 'maj' && q !== 'min',
        template: makeTemplate(r, INTERVALS[q]),
      });
    }
  }
  return vocab;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na < 1e-12 || nb < 1e-12) return 0;
  return dot / Math.sqrt(na * nb);
}

/** Penalty multiplier applied to beta chord scores so triads win ties. */
export const BETA_PENALTY = 0.96;

/**
 * Similarity of one chroma frame to every chord in the vocabulary (0..1).
 * `silence` (0..1) raises the "no chord" score; flat (noise-like) chroma raises it too.
 */
export function scoreChroma(
  chroma: Float32Array,
  vocab: ChordDef[],
  silence: number,
  out: Float32Array = new Float32Array(vocab.length),
): Float32Array {
  const flat = chromaFlatness(chroma);
  for (let i = 0; i < vocab.length; i++) {
    const c = vocab[i];
    if (c.quality === 'none') {
      out[i] = Math.max(silence, 0.25 + 0.55 * flat);
    } else {
      const s = cosineSimilarity(chroma, c.template);
      out[i] = c.beta ? s * BETA_PENALTY : s;
    }
  }
  return out;
}

/** Converts similarity scores into a probability distribution (softmax with temperature). */
export function softmax(scores: Float32Array, beta: number, out: Float32Array = new Float32Array(scores.length)): Float32Array {
  let max = -Infinity;
  for (let i = 0; i < scores.length; i++) if (scores[i] > max) max = scores[i];
  let sum = 0;
  for (let i = 0; i < scores.length; i++) {
    out[i] = Math.exp(beta * (scores[i] - max));
    sum += out[i];
  }
  for (let i = 0; i < scores.length; i++) out[i] /= sum;
  return out;
}

/** Sharpness of the emission model: higher = trusts single frames more. */
export const EMISSION_BETA = 25;

/** Maps RMS level to a 0..1 "silence" value (1 below -60 dBFS, 0 above -45 dBFS). */
export function silenceFromRms(rmsValue: number): number {
  const db = 20 * Math.log10(rmsValue + 1e-12);
  if (db <= -60) return 1;
  if (db >= -45) return 0;
  return (-45 - db) / 15;
}
