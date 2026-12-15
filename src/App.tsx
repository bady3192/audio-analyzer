import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { MicPanel } from './components/MicPanel';
import { FilePanel } from './components/FilePanel';
import { VideoPanel } from './components/VideoPanel';
import { detectSupport } from './audio/support';

type Tab = 'mic' | 'file' | 'video';
type Theme = 'system' | 'light' | 'dark';

const TABS: { id: Tab; label: string }[] = [
  { id: 'mic', label: 'Мікрофон' },
  { id: 'file', label: 'Аудіофайл' },
  { id: 'video', label: 'Відео' },
];

const THEME_KEY = 'audio-analyzer:theme';
const BETA_KEY = 'audio-analyzer:beta';

function readPref<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode) */
  }
}

export default function App() {
  const support = useMemo(detectSupport, []);
  const [tab, setTab] = useState<Tab>('mic');
  const [theme, setTheme] = useState<Theme>(() => readPref<Theme>(THEME_KEY, 'system', ['system', 'light', 'dark']));
  const [includeBeta, setIncludeBeta] = useState(() => readPref(BETA_KEY, 'off', ['on', 'off']) === 'on');
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ mic: null, file: null, video: null });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    writePref(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => writePref(BETA_KEY, includeBeta ? 'on' : 'off'), [includeBeta]);

  const unsupported = !support.audioContext || !support.offlineAudio || !support.workers;

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === tab);
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  };

  return (
    <div className="app">
      <a className="skip" href="#main">
        До основного вмісту
      </a>
      <header className="header">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}icons/icon.svg`} alt="" width={32} height={32} />
          <h1>Аналізатор акордів</h1>
        </div>
        <div className="header__tools">
          <label className="check">
            <input type="checkbox" checked={includeBeta} onChange={(e) => setIncludeBeta(e.target.checked)} />
            <span>
              7 / m7 / dim <span className="badge">beta</span>
            </span>
          </label>
          <label className="select">
            <span className="visually-hidden">Тема</span>
            <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)} aria-label="Тема оформлення">
              <option value="system">Тема: системна</option>
              <option value="light">Тема: світла</option>
              <option value="dark">Тема: темна</option>
            </select>
          </label>
        </div>
      </header>

      {unsupported && (
        <p className="warning" role="alert">
          Ваш браузер не підтримує Web Audio API / Web Workers. Скористайтеся актуальною версією Chrome, Edge, Firefox або Safari.
        </p>
      )}

      <div className="tabs" role="tablist" aria-label="Джерело звуку" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el;
            }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className="tab"
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <main id="main">
        {/* Panels stay mounted so switching tabs keeps results; mic keeps running until Stop. */}
        <section role="tabpanel" id="panel-mic" aria-labelledby="tab-mic" hidden={tab !== 'mic'}>
          <MicPanel includeBeta={includeBeta} secure={support.secureContext} />
        </section>
        <section role="tabpanel" id="panel-file" aria-labelledby="tab-file" hidden={tab !== 'file'}>
          <FilePanel includeBeta={includeBeta} />
        </section>
        <section role="tabpanel" id="panel-video" aria-labelledby="tab-video" hidden={tab !== 'video'}>
          <VideoPanel includeBeta={includeBeta} />
        </section>
      </main>

      <footer className="footer">
        <p>
          🔒 Усе обчислюється локально у вашому браузері. Аудіо та відео нікуди не надсилаються; немає аналітики та cookies.
        </p>
        <p className="muted small">
          Результати — евристичний DSP-аналіз (chroma + шаблони акордів + HMM), а не гарантована студійна точність.
        </p>
      </footer>
    </div>
  );
}
