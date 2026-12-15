export type StatusKind = 'idle' | 'requesting' | 'analyzing' | 'paused' | 'done' | 'cancelled' | 'error' | 'unsupported';

const LABELS: Record<StatusKind, string> = {
  idle: 'Очікування',
  requesting: 'Запит дозволу…',
  analyzing: 'Аналіз…',
  paused: 'Пауза',
  done: 'Готово',
  cancelled: 'Скасовано',
  error: 'Помилка',
  unsupported: 'Браузер не підтримується',
};

export function Status({ kind, message }: { kind: StatusKind; message?: string | null }) {
  return (
    <div className={`status status--${kind}`} role="status" aria-live="polite">
      <span className="status__dot" aria-hidden="true" />
      <span className="status__label">{LABELS[kind]}</span>
      {message ? <span className="status__msg">{message}</span> : null}
    </div>
  );
}
