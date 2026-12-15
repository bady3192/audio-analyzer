import { PITCH_NAMES, type ChordDef } from './chords';

/** Krumhansl–Kessler key profiles (probe-tone ratings), index 0 = tonic. */
export const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
export const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export interface KeyResult {
  tonic: number;
  mode: 'major' | 'minor';
  /** e.g. "C major", "F# minor" */
  label: string;
  /** Pearson correlation with the winning profile (-1..1). */
  correlation: number;
  /** Heuristic 0..1: margin between the best and the second-best key. */
  confidence: number;
}

function pearson(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = a.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  if (da < 1e-12 || db < 1e-12) return 0;
  return num / Math.sqrt(da * db);
}

/** Krumhansl–Schmuckler key finding: correlate the pitch-class distribution with all 24 rotated profiles. */
export function estimateKey(pcp: ArrayLike<number>): KeyResult | null {
  let total = 0;
  for (let i = 0; i < 12; i++) total += pcp[i];
  if (!(total > 1e-9)) return null;

  const scores: { tonic: number; mode: 'major' | 'minor'; r: number }[] = [];
  const rotated = new Float64Array(12);
  for (const mode of ['major', 'minor'] as const) {
    const profile = mode === 'major' ? KK_MAJOR : KK_MINOR;
    for (let tonic = 0; tonic < 12; tonic++) {
      for (let i = 0; i < 12; i++) rotated[i] = pcp[(i + tonic) % 12];
      scores.push({ tonic, mode, r: pearson(rotated, profile) });
    }
  }
  scores.sort((a, b) => b.r - a.r);
  const best = scores[0];
  const second = scores[1];
  const margin = best.r - second.r;
  const confidence = Math.max(0, Math.min(1, best.r)) * Math.min(1, margin / 0.15 + 0.3);
  return {
    tonic: best.tonic,
    mode: best.mode,
    label: `${PITCH_NAMES[best.tonic]} ${best.mode}`,
    correlation: best.r,
    confidence: Math.max(0, Math.min(1, confidence)),
  };
}

/** Pitch-class histogram from chord durations (each chord adds its template weighted by duration). */
export function chordHistogram(
  segments: { chord: string; start: number; end: number }[],
  vocab: ChordDef[],
): Float64Array {
  const byLabel = new Map(vocab.map((c) => [c.label, c]));
  const h = new Float64Array(12);
  for (const s of segments) {
    const c = byLabel.get(s.chord);
    if (!c || c.root < 0) continue;
    const dur = Math.max(0, s.end - s.start);
    for (let i = 0; i < 12; i++) h[i] += c.template[i] * dur;
  }
  return h;
}

/** Combines a chroma sum and a chord histogram (both normalized to unit sum) and estimates the key. */
export function estimateKeyCombined(chromaSum: ArrayLike<number>, chordHist: ArrayLike<number> | null): KeyResult | null {
  const mix = new Float64Array(12);
  const add = (v: ArrayLike<number>, w: number) => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += v[i];
    if (s <= 0) return;
    for (let i = 0; i < 12; i++) mix[i] += (w * v[i]) / s;
  };
  add(chromaSum, 1);
  if (chordHist) add(chordHist, 1);
  return estimateKey(mix);
}

export function keyLabelUk(k: KeyResult | null): string {
  if (!k) return '—';
  return `${PITCH_NAMES[k.tonic]} ${k.mode === 'major' ? 'мажор' : 'мінор'}`;
}
