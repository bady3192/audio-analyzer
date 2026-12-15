import { useMicrophone } from '../hooks/useMicrophone';
import { Status, type StatusKind } from './Status';
import { ChordTimeline, CurrentChord } from './ChordTimeline';
import { LevelMeter } from './Waveform';
import { Controls, ResultSummary } from './Controls';
import { formatTime } from './format';

export function MicPanel({ includeBeta, secure }: { includeBeta: boolean; secure: boolean }) {
  const mic = useMicrophone(includeBeta);
  const running = mic.status === 'running';
  const kind: StatusKind =
    mic.status === 'running' ? 'analyzing' : mic.status === 'requesting' ? 'requesting' : mic.status === 'error' ? 'error' : mic.status === 'unsupported' ? 'unsupported' : 'idle';

  return (
    <div className="panel">
      {!secure && (
        <p className="warning" role="alert">
          Мікрофон працює лише на HTTPS або localhost. Відкрийте застосунок за захищеною адресою.
        </p>
      )}
      <div className="row">
        <button
          type="button"
          className={`primary${running ? ' danger' : ''}`}
          onClick={() => (running ? mic.stop() : void mic.start())}
          disabled={mic.status === 'requesting' || mic.status === 'unsupported' || !secure}
          aria-pressed={running}
          data-testid="mic-toggle"
        >
          {running ? '■ Стоп' : '● Старт'}
        </button>
        <button type="button" onClick={mic.clear} disabled={running || mic.snap.segments.length === 0}>
          Очистити
        </button>
        <Status
          kind={kind}
          message={
            mic.status === 'unsupported'
              ? 'Потрібні getUserMedia та AudioWorklet (сучасний Chrome, Edge, Firefox або Safari).'
              : mic.error ?? (running ? formatTime(mic.snap.elapsed) : null)
          }
        />
      </div>
      <div className="live">
        <CurrentChord chord={running ? mic.snap.chord : 'N'} confidence={running ? mic.snap.confidence : 0} />
        <div className="live__side">
          <LevelMeter level={running ? mic.snap.level : 0} />
          <ResultSummary keyResult={mic.snap.key} tempo={mic.snap.tempo} />
        </div>
      </div>
      <h3>Історія</h3>
      <ChordTimeline segments={mic.snap.segments} duration={mic.snap.elapsed} listLimit={40} follow={running} />
      <Controls source={{ type: 'microphone', duration: mic.snap.elapsed }} segments={mic.snap.segments} keyResult={mic.snap.key} tempo={mic.snap.tempo} />
    </div>
  );
}
