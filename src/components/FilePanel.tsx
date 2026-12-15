import { useEffect, useRef, useState } from 'react';
import { useFileAnalysis } from '../hooks/useFileAnalysis';
import { Status, type StatusKind } from './Status';
import { ChordTimeline, CurrentChord } from './ChordTimeline';
import { Waveform } from './Waveform';
import { Controls, ResultSummary } from './Controls';

export function FilePanel({ includeBeta }: { includeBeta: boolean }) {
  const fa = useFileAnalysis(includeBeta);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState(0);
  const busy = fa.status === 'decoding' || fa.status === 'analyzing';
  const kind: StatusKind = busy ? 'analyzing' : fa.status === 'done' ? 'done' : fa.status === 'cancelled' ? 'cancelled' : fa.status === 'error' ? 'error' : 'idle';

  // Smooth playhead while the preview plays.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    let raf = 0;
    const loop = () => {
      setTime(a.currentTime);
      if (!a.paused) raf = requestAnimationFrame(loop);
    };
    const onPlay = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };
    const onSeek = () => setTime(a.currentTime);
    a.addEventListener('play', onPlay);
    a.addEventListener('seeked', onSeek);
    return () => {
      cancelAnimationFrame(raf);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('seeked', onSeek);
    };
  }, [fa.fileUrl]);

  const seek = (t: number) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = t;
    setTime(t);
    void a.play().catch(() => undefined);
  };

  const duration = fa.result?.duration ?? (audioRef.current?.duration || 0);
  const segments = fa.result?.segments ?? [];
  const active = segments.find((s) => s.start <= time && time < s.end);

  return (
    <div className="panel">
      <div className="row">
        <label className="file">
          <span>Оберіть аудіофайл</span>
          <input
            type="file"
            accept="audio/*"
            data-testid="audio-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) fa.analyze(f);
              e.target.value = '';
            }}
          />
        </label>
        {busy && (
          <button type="button" className="danger" onClick={fa.cancel} data-testid="cancel">
            Скасувати
          </button>
        )}
        {!busy && fa.file && (
          <button type="button" onClick={fa.reanalyze}>
            Проаналізувати знову
          </button>
        )}
        <Status
          kind={kind}
          message={fa.error ?? (fa.status === 'decoding' ? 'Декодування…' : fa.file ? fa.file.name : 'Файл не залишає ваш пристрій.')}
        />
      </div>
      {busy && (
        <div className="progress">
          <progress
            max={1}
            value={fa.status === 'decoding' ? undefined : fa.progress}
            aria-label="Прогрес аналізу"
            data-testid="progress"
          />
          <span>{fa.status === 'decoding' ? 'Декодування…' : `${Math.round(fa.progress * 100)}%`}</span>
        </div>
      )}
      {fa.fileUrl && <audio ref={audioRef} src={fa.fileUrl} controls preload="metadata" className="player" />}
      {fa.peaks && <Waveform peaks={fa.peaks} duration={duration} currentTime={time} onSeek={seek} />}
      {fa.result && (
        <>
          <div className="live">
            <CurrentChord chord={active?.chord ?? 'N'} confidence={active?.confidence ?? 0} />
            <div className="live__side">
              <ResultSummary keyResult={fa.result.key} tempo={fa.result.tempo} />
            </div>
          </div>
          <h3>Сегменти ({segments.length})</h3>
          <ChordTimeline segments={segments} duration={fa.result.duration} currentTime={time} onSeek={seek} follow />
          <Controls source={{ type: 'audio', name: fa.file?.name, duration: fa.result.duration }} segments={segments} keyResult={fa.result.key} tempo={fa.result.tempo} />
        </>
      )}
    </div>
  );
}
