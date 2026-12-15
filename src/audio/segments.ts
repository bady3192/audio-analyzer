export interface Segment {
  start: number;
  end: number;
  chord: string;
  confidence: number;
}

/** Merges per-frame labels into segments. Frame i covers [times[i], times[i] + frameDur). */
export function framesToSegments(
  labels: string[],
  confidences: ArrayLike<number>,
  times: ArrayLike<number>,
  frameDur: number,
): Segment[] {
  const out: Segment[] = [];
  let cur: { chord: string; start: number; end: number; confSum: number; n: number } | null = null;
  for (let i = 0; i < labels.length; i++) {
    const t = times[i];
    if (cur && cur.chord === labels[i]) {
      cur.end = t + frameDur;
      cur.confSum += confidences[i];
      cur.n++;
    } else {
      if (cur) out.push(finish(cur));
      cur = { chord: labels[i], start: t, end: t + frameDur, confSum: confidences[i], n: 1 };
    }
  }
  if (cur) out.push(finish(cur));
  // Close tiny gaps between consecutive segments.
  for (let i = 1; i < out.length; i++) {
    if (out[i].start > out[i - 1].end && out[i].start - out[i - 1].end < frameDur * 2) out[i - 1].end = out[i].start;
  }
  return out;
}

function finish(c: { chord: string; start: number; end: number; confSum: number; n: number }): Segment {
  return { chord: c.chord, start: round3(c.start), end: round3(c.end), confidence: round3(c.confSum / c.n) };
}

export const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Absorbs segments shorter than `minDur` into the longer neighbour. */
export function mergeShortSegments(segments: Segment[], minDur: number): Segment[] {
  const segs = segments.map((s) => ({ ...s }));
  let changed = true;
  while (changed && segs.length > 1) {
    changed = false;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (s.end - s.start >= minDur) continue;
      const prev = segs[i - 1];
      const next = segs[i + 1];
      const target = !prev ? next : !next ? prev : prev.end - prev.start >= next.end - next.start ? prev : next;
      if (!target) continue;
      const tDur = target.end - target.start;
      const sDur = s.end - s.start;
      target.confidence = round3((target.confidence * tDur + s.confidence * sDur * 0.5) / (tDur + sDur));
      target.start = Math.min(target.start, s.start);
      target.end = Math.max(target.end, s.end);
      segs.splice(i, 1);
      changed = true;
      break;
    }
    // Re-join neighbours that became identical.
    for (let i = 1; i < segs.length; i++) {
      if (segs[i].chord === segs[i - 1].chord) {
        const a = segs[i - 1];
        const b = segs[i];
        const da = a.end - a.start;
        const db = b.end - b.start;
        a.confidence = round3((a.confidence * da + b.confidence * db) / Math.max(1e-9, da + db));
        a.end = b.end;
        segs.splice(i, 1);
        i--;
      }
    }
  }
  return segs;
}

/**
 * Collects live observations keyed by media time (quantized to `binSec`), so that
 * seeking back and replaying a video overwrites the earlier observation for that time.
 */
export class TimelineRecorder {
  private readonly bins = new Map<number, { chord: string; confidence: number }>();
  constructor(readonly binSec = 0.1) {}

  clear(): void {
    this.bins.clear();
  }

  get size(): number {
    return this.bins.size;
  }

  add(time: number, chord: string, confidence: number): void {
    if (!(time >= 0)) return;
    this.bins.set(Math.floor(time / this.binSec), { chord, confidence });
  }

  segments(): Segment[] {
    const keys = [...this.bins.keys()].sort((a, b) => a - b);
    const out: Segment[] = [];
    let cur: { chord: string; start: number; end: number; confSum: number; n: number; lastKey: number } | null = null;
    for (const k of keys) {
      const o = this.bins.get(k)!;
      if (cur && cur.chord === o.chord && k - cur.lastKey <= 3) {
        cur.end = (k + 1) * this.binSec;
        cur.confSum += o.confidence;
        cur.n++;
        cur.lastKey = k;
      } else {
        if (cur) out.push(finish(cur));
        cur = { chord: o.chord, start: k * this.binSec, end: (k + 1) * this.binSec, confSum: o.confidence, n: 1, lastKey: k };
      }
    }
    if (cur) out.push(finish(cur));
    return out;
  }
}
