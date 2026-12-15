import type { Segment } from './segments';
import type { KeyResult } from './key';
import type { TempoResult } from './bpm';

export interface ExportPayload {
  source: { type: 'microphone' | 'audio' | 'video'; name?: string; duration?: number };
  generatedAt: string;
  key: string | null;
  keyConfidence: number | null;
  bpm: number | null;
  bpmApprox: boolean;
  segments: Segment[];
  note: string;
}

export function buildPayload(
  source: ExportPayload['source'],
  segments: Segment[],
  key: KeyResult | null,
  tempo: TempoResult | null,
): ExportPayload {
  return {
    source,
    generatedAt: new Date().toISOString(),
    key: key?.label ?? null,
    keyConfidence: key ? Math.round(key.confidence * 1000) / 1000 : null,
    bpm: tempo ? tempo.bpm : null,
    bpmApprox: tempo ? tempo.approx : true,
    segments,
    note: 'Heuristic DSP analysis; results are approximate.',
  };
}

export function toJSON(payload: ExportPayload): string {
  return JSON.stringify(payload, null, 2);
}

function csvField(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(segments: Segment[]): string {
  const lines = ['start,end,chord,confidence'];
  for (const s of segments) {
    lines.push([s.start.toFixed(3), s.end.toFixed(3), s.chord, s.confidence.toFixed(3)].map(csvField).join(','));
  }
  return lines.join('\n') + '\n';
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function baseName(name: string | undefined, fallback: string): string {
  if (!name) return fallback;
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_');
  return stem || fallback;
}
