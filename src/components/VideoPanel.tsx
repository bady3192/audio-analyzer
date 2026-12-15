import { useRef } from 'react';
import { useVideoAnalysis } from '../hooks/useVideoAnalysis';
import { Status, type StatusKind } from './Status';
import { ChordTimeline, CurrentChord } from './ChordTimeline';
import { LevelMeter } from './Waveform';
import { Controls, ResultSummary } from './Controls';
import { formatTime } from './format';

export function VideoPanel({ includeBeta }: { includeBeta: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const va = useVideoAnalysis(videoRef, includeBeta);
  const kind: StatusKind =
    va.status === 'analyzing' || va.status === 'starting'
      ? 'analyzing'
      : va.status === 'paused'
        ? 'paused'
        : va.status === 'ended'
          ? 'done'
          : va.status === 'error'
            ? 'error'
            : va.status === 'unsupported'
              ? 'unsupported'
              : 'idle';
  const playing = va.status === 'analyzing' || va.status === 'starting';

  return (
    <div className="panel">
      <div className="row">
        <label className="file">
          <span>Оберіть відеофайл</span>
          <input
            type="file"
            accept="video/*"
            data-testid="video-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) va.load(f);
              e.target.value = '';
            }}
            disabled={va.status === 'unsupported'}
          />
        </label>
        {va.url && (
          <button type="button" className="primary" onClick={() => (playing ? videoRef.current?.pause() : void va.play())}>
            {playing ? '❚❚ Пауза' : '▶ Відтворити й аналізувати'}
          </button>
        )}
        {va.url && (
          <button type="button" onClick={va.clearTimeline} disabled={va.snap.segments.length === 0}>
            Очистити таймлайн
          </button>
        )}
        <Status
          kind={kind}
          message={va.error ?? (va.file ? `${va.file.name} · ${formatTime(va.snap.currentTime)} / ${formatTime(va.snap.duration)}` : 'Аналізується звукова доріжка під час відтворення.')}
        />
      </div>
      {va.url && (
        <div className="video-wrap">
          <video key={va.url} ref={videoRef} src={va.url} controls playsInline preload="metadata" className="video" />
          <div className="video-wrap__overlay">
            <CurrentChord chord={playing ? va.snap.chord : 'N'} confidence={playing ? va.snap.confidence : 0} />
            <LevelMeter level={va.snap.level} />
            <ResultSummary keyResult={va.snap.key} tempo={va.snap.tempo} />
          </div>
        </div>
      )}
      {va.url && (
        <>
          <h3>Таймлайн (синхронізований з відео)</h3>
          <ChordTimeline segments={va.snap.segments} duration={va.snap.duration} currentTime={va.snap.currentTime} onSeek={va.seek} follow />
          <p className="muted small">Перемотування назад і повторне відтворення уточнює таймлайн. Ділянки, які ще не відтворювались, не проаналізовано.</p>
          <Controls source={{ type: 'video', name: va.file?.name, duration: va.snap.duration }} segments={va.snap.segments} keyResult={va.snap.key} tempo={va.snap.tempo} />
        </>
      )}
    </div>
  );
}
