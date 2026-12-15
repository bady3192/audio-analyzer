import { NO_CHORD, PITCH_NAMES } from '../audio/chords';

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export const pct = (x: number): string => `${Math.round(x * 100)}%`;

export function chordDisplay(label: string): string {
  return label === NO_CHORD ? '—' : label;
}

export function chordAria(label: string): string {
  return label === NO_CHORD ? 'немає акорду' : label;
}

/** Colour by root (hue wheel of fifths), lighter for major, darker for minor-type chords. */
export function chordColor(label: string): string {
  if (label === NO_CHORD) return 'var(--chord-none)';
  const root = PITCH_NAMES.findIndex((p) => label.startsWith(p) && !(p.length === 1 && (label[1] === '#' || label[1] === 'b')));
  const fifths = ((root * 7) % 12 + 12) % 12;
  const hue = fifths * 30;
  const minorish = /m(?!aj)|dim/.test(label.slice(PITCH_NAMES[root]?.length ?? 1));
  return `hsl(${hue} ${minorish ? 55 : 70}% ${minorish ? 38 : 50}%)`;
}
