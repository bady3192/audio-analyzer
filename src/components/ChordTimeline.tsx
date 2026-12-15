import { useEffect, useRef } from 'react';
import type { Segment } from '../audio/segments';
import { chordAria, chordColor, chordDisplay, formatTime, pct } from './format';

interface ChordTimelineProps {
  segments: Segment[];
  duration: number;
  currentTime?: number;
  onSeek?: (t: number) => void;
  /** Show only the most recent N segments in the list (live mode). */
  listLimit?: number;
  follow?: boolean;
}

export function ChordTimeline({ segments, duration, currentTime, onSeek, listLimit, follow }: ChordTimelineProps) {
  const total = Math.max(duration, segments.at(-1)?.end ?? 0, 0.001);
  const activeIdx = currentTime === undefined ? -1 : segments.findIndex((s) => s.start <= currentTime && currentTime < s.end);
  const listRef = useRef<HTMLOListElement>(null);
  const list = listLimit ? segments.slice(-listLimit) : segments;
  const offset = segments.length - list.length;

  useEffect(() => {
    if (!follow || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>('[aria-current="true"]') ?? listRef.current.lastElementChild;
    if (el && 'scrollIntoView' in el) (el as HTMLElement).scrollIntoView({ block: 'nearest' });
  }, [follow, activeIdx, segments.length]);

  if (segments.length === 0) {
    return <p className="muted">Таймлайн акордів з’явиться тут.</p>;
  }

  return (
    <section className="timeline" aria-label="Таймлайн акордів">
      <div className="timeline__bar">
        {segments.map((s, i) => (
          <button
            type="button"
            key={`${s.start}-${i}`}
            className={`timeline__seg${i === activeIdx ? ' is-active' : ''}`}
            style={{ left: `${(s.start / total) * 100}%`, width: `${((s.end - s.start) / total) * 100}%`, background: chordColor(s.chord), opacity: 0.45 + 0.55 * s.confidence }}
            title={`${chordDisplay(s.chord)} · ${formatTime(s.start)}–${formatTime(s.end)} · ${pct(s.confidence)}`}
            aria-label={`${chordAria(s.chord)}, з ${formatTime(s.start)} до ${formatTime(s.end)}, впевненість ${pct(s.confidence)}`}
            tabIndex={-1}
            onClick={() => onSeek?.(s.start)}
          >
            {(s.end - s.start) / total > 0.03 ? chordDisplay(s.chord) : ''}
          </button>
        ))}
        {currentTime !== undefined && <div className="timeline__playhead" style={{ left: `${(currentTime / total) * 100}%` }} aria-hidden="true" />}
      </div>
      <ol className="seglist" ref={listRef} data-testid="segment-list">
        {list.map((s, j) => {
          const i = j + offset;
          return (
            <li key={`${s.start}-${i}`} aria-current={i === activeIdx ? 'true' : undefined}>
              <button type="button" className="seglist__item" onClick={() => onSeek?.(s.start)} disabled={!onSeek}>
                <span className="seglist__swatch" style={{ background: chordColor(s.chord) }} aria-hidden="true" />
                <span className="seglist__chord">{chordDisplay(s.chord)}</span>
                <span className="seglist__time">
                  {formatTime(s.start)}–{formatTime(s.end)}
                </span>
                <span className="seglist__conf" title="Впевненість">
                  {pct(s.confidence)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function CurrentChord({ chord, confidence }: { chord: string; confidence: number }) {
  return (
    <div className="current" aria-live="polite" aria-atomic="true">
      <div className="current__chord" style={{ color: chord === 'N' ? undefined : chordColor(chord) }} data-testid="current-chord">
        {chordDisplay(chord)}
      </div>
      <div className="current__conf">
        Впевненість: <strong>{pct(confidence)}</strong>
      </div>
    </div>
  );
}
