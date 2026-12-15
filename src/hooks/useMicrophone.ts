import { useCallback, useEffect, useRef, useState } from 'react';
import { createLiveGraph, type LiveGraph } from '../audio/liveGraph';
import { TimelineRecorder, mergeShortSegments, type Segment } from '../audio/segments';
import type { KeyResult } from '../audio/key';
import type { TempoResult } from '../audio/bpm';

export type MicStatus = 'idle' | 'requesting' | 'running' | 'error' | 'unsupported';

export interface MicSnapshot {
  chord: string;
  confidence: number;
  level: number;
  elapsed: number;
  segments: Segment[];
  key: KeyResult | null;
  tempo: TempoResult | null;
}

const EMPTY: MicSnapshot = { chord: 'N', confidence: 0, level: 0, elapsed: 0, segments: [], key: null, tempo: null };
const UI_INTERVAL_MS = 100; // 10 updates per second

function describeError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') return 'Доступ до мікрофона заборонено. Дозвольте його в налаштуваннях сайту.';
    if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') return 'Мікрофон не знайдено.';
    if (err.name === 'NotReadableError') return 'Мікрофон зайнятий іншою програмою.';
  }
  return err instanceof Error ? err.message : String(err);
}

export function useMicrophone(includeBeta: boolean) {
  const [status, setStatus] = useState<MicStatus>(() =>
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof AudioWorkletNode === 'function' ? 'idle' : 'unsupported',
  );
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState<MicSnapshot>(EMPTY);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const graphRef = useRef<LiveGraph | null>(null);
  const timerRef = useRef<number | null>(null);
  const recRef = useRef(new TimelineRecorder(0.1));
  const latestRef = useRef({ chord: 'N', confidence: 0, level: 0 });
  const startTimeRef = useRef(0);
  const runIdRef = useRef(0);

  const teardown = useCallback(() => {
    runIdRef.current++;
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    graphRef.current?.dispose();
    graphRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    const ctx = ctxRef.current;
    ctxRef.current = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
  }, []);

  const stop = useCallback(() => {
    teardown();
    setStatus((s) => (s === 'unsupported' ? s : 'idle'));
    setSnap((s) => ({ ...s, level: 0 }));
  }, [teardown]);

  const start = useCallback(async () => {
    if (status === 'running' || status === 'requesting' || status === 'unsupported') return;
    teardown();
    const runId = runIdRef.current;
    setError(null);
    setStatus('requesting');
    // Create the context synchronously inside the click handler (autoplay policies).
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    ctxRef.current = ctx;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
      if (runId !== runIdRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      stream.getAudioTracks().forEach((t) =>
        t.addEventListener('ended', () => {
          if (runId === runIdRef.current) {
            teardown();
            setError('Мікрофон від’єднано.');
            setStatus('error');
          }
        }),
      );
      await ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      recRef.current.clear();
      startTimeRef.current = ctx.currentTime;
      const graph = await createLiveGraph(ctx, source, includeBeta, (r, time, frameSec) => {
        latestRef.current = { chord: r.chord, confidence: r.confidence, level: r.rms };
        recRef.current.add(Math.max(0, time - startTimeRef.current - frameSec / 2), r.chord, r.confidence);
      });
      if (runId !== runIdRef.current) {
        graph.dispose();
        return;
      }
      graphRef.current = graph;
      setStatus('running');
      timerRef.current = window.setInterval(() => {
        const g = graphRef.current;
        const c = ctxRef.current;
        if (!g || !c) return;
        const l = latestRef.current;
        setSnap({
          chord: l.chord,
          confidence: l.confidence,
          level: l.level,
          elapsed: c.currentTime - startTimeRef.current,
          segments: mergeShortSegments(recRef.current.segments(), 0.25),
          key: g.tracker.key(),
          tempo: g.tracker.tempo(),
        });
      }, UI_INTERVAL_MS);
    } catch (err) {
      if (runId !== runIdRef.current) return;
      teardown();
      setError(describeError(err));
      setStatus('error');
    }
  }, [includeBeta, status, teardown]);

  const clear = useCallback(() => {
    recRef.current.clear();
    setSnap(EMPTY);
  }, []);

  // Stop everything when the component unmounts or the page is hidden for good.
  useEffect(() => {
    const onHide = () => teardown();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      teardown();
    };
  }, [teardown]);

  return { status, error, snap, start, stop, clear };
}
