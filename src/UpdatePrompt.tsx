import { useEffect, useRef, useState } from 'react';

/** Registers the service worker (production only) and offers a reload when a new version is ready. */
export function UpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const updateRef = useRef<((reload?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    void import('virtual:pwa-register').then(({ registerSW }) => {
      if (cancelled) return;
      updateRef.current = registerSW({
        onNeedRefresh: () => setNeedRefresh(true),
        onOfflineReady: () => setOfflineReady(true),
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!needRefresh && !offlineReady) return null;
  return (
    <div className="toast" role="status">
      {needRefresh ? (
        <>
          <span>Доступна нова версія.</span>
          <button type="button" onClick={() => void updateRef.current?.(true)}>
            Оновити
          </button>
        </>
      ) : (
        <span>Застосунок готовий до роботи офлайн.</span>
      )}
      <button type="button" aria-label="Закрити" onClick={() => (setNeedRefresh(false), setOfflineReady(false))}>
        ✕
      </button>
    </div>
  );
}
