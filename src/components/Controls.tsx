import type { Segment } from '../audio/segments';
import type { KeyResult } from '../audio/key';
import { keyLabelUk } from '../audio/key';
import type { TempoResult } from '../audio/bpm';
import { buildPayload, downloadText, toCSV, toJSON, baseName, type ExportPayload } from '../audio/export';
import { pct } from './format';

export function ResultSummary({ keyResult, tempo }: { keyResult: KeyResult | null; tempo: TempoResult | null }) {
  return (
    <dl className="summary">
      <div>
        <dt>Тональність</dt>
        <dd data-testid="key">
          {keyLabelUk(keyResult)}
          {keyResult ? <small> ({pct(keyResult.confidence)})</small> : null}
        </dd>
      </div>
      <div>
        <dt>Темп</dt>
        <dd data-testid="bpm">
          {tempo ? (
            <>
              {tempo.approx ? '≈ ' : ''}
              {Math.round(tempo.bpm)} BPM {tempo.approx ? <small>(approx)</small> : <small>({pct(tempo.confidence)})</small>}
            </>
          ) : (
            '—'
          )}
        </dd>
      </div>
    </dl>
  );
}

interface ControlsProps {
  source: ExportPayload['source'];
  segments: Segment[];
  keyResult: KeyResult | null;
  tempo: TempoResult | null;
}

/** Export buttons (JSON / CSV). Files are generated locally and downloaded via a blob: URL. */
export function Controls({ source, segments, keyResult, tempo }: ControlsProps) {
  const disabled = segments.length === 0;
  const stem = baseName(source.name, source.type === 'microphone' ? 'microphone' : 'analysis');
  return (
    <div className="controls" role="group" aria-label="Експорт">
      <button
        type="button"
        disabled={disabled}
        onClick={() => downloadText(`${stem}-chords.json`, toJSON(buildPayload(source, segments, keyResult, tempo)), 'application/json')}
      >
        Експорт JSON
      </button>
      <button type="button" disabled={disabled} onClick={() => downloadText(`${stem}-chords.csv`, toCSV(segments), 'text/csv')}>
        Експорт CSV
      </button>
    </div>
  );
}
