import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { createLiveGraph, type LiveGraph } from '../audio/liveGraph';
import { TimelineRecorder, mergeShortSegments, type Segment } from '../audio/segments';
import type { KeyResult } from '../audio/key';
import type { TempoResult } from '../audio/bpm';

export type VideoStatus = 'idle' | 'ready' | 'starting' | 'analyzing' | 'paused' | 'ended' | 'error' | 'unsupported';

export interface VideoSnapshot {
  chord: string;
  confidence: number;
  level: number;
  currentTime: number;
  duration: number;
  segments: Segment[];
  key: KeyResult | null;
  tempo: TempoResult | null;
}

const EMPTY: VideoSnapshot = { chord: 'N', confidence: 0, level: 0, currentTime: 0, duration: 0, segments: [], key: null, tempo: null };

/**
 * Analyses the audio track of a local video while it plays:
 * <video src=blob:…> → MediaElementAudioSourceNode → (speakers + AudioWorklet frame extractor).
 * Chord observations are stored by media time, so seeking and replaying refine the timeline.
 */
export function useVideoAnalysis(videoRef: RefObject<HTMLVideoElement | null>, includeBeta: boolean) {
  const [status, setStatus] = useState<VideoStatus>(() => (typeof AudioWorkletNode === 'function' ? 'idle' : 'unsupported'));
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [snap, setSnap] = useState<VideoSnapshot>(EMPTY);

  const ctxRef = useRef<AudioContext | null>(null);
  const graphRef = useRef<LiveGraph | null>(null);
  const boundElRef = useRef<HTMLVideoElement | null>(null);
  const recRef = useRef(new TimelineRecorder(0.1));
  const latestRef = useRef({ chord: 'N', confidence: 0, level: 0 });
  const timerRef = useRef<number | null>(null);

  const teardown = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    graphRef.current?.dispose();
    graphRef.current = null;
    boundElRef.current = null;
    const ctx = ctxRef.current;
    ctxRef.current = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
  }, []);

  const tick = useCallback(() => {
    const v = videoRef.current;
    const g = graphRef.current;
    if (!v) return;
    const l = latestRef.current;
    setSnap({
      chord: l.chord,
      confidence: l.confidence,
      level: v.paused ? 0 : l.level,
      currentTime: v.currentTime,
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      segments: mergeShortSegments(recRef.current.segments(), 0.25),
      key: g?.tracker.key() ?? null,
      tempo: g?.tracker.tempo() ?? null,
    });
  }, [videoRef]);

  /** Builds the audio graph for the current <video> element (once per element). */
  const ensureGraph = useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    if (graphRef.current && boundElRef.current === v) {
      await ctxRef.current?.resume();
      return;
    }
    teardown();
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    ctxRef.current = ctx;
    boundElRef.current = v;
    const source = ctx.createMediaElementSource(v);
    source.connect(ctx.destination); // keep the sound audible
    await ctx.resume();
    const graph = await createLiveGraph(ctx, source, includeBeta, (r, _time, frameSec) => {
      latestRef.current = { chord: r.chord, confidence: r.confidence, level: r.rms };
      const el = videoRef.current;
      if (!el || el.paused || el.seeking) return;
      recRef.current.add(el.currentTime - frameSec / 2, r.chord, r.confidence);
    });
    if (ctxRef.current !== ctx) {
      graph.dispose();
      return;
    }
    graphRef.current = graph;
    if (timerRef.current === null) timerRef.current = window.setInterval(tick, 100);
  }, [includeBeta, teardown, tick, videoRef]);

  const load = useCallback(
    (f: File) => {
      teardown();
      recRef.current.clear();
      setError(null);
      setSnap(EMPTY);
      setFile(f);
      setUrl(URL.createObjectURL(f));
      setStatus('ready');
    },
    [teardown],
  );

  /** Explicit user action: unlock audio and start playback + analysis. */
  const play = useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    setStatus('starting');
    try {
      await ensureGraph();
      await v.play();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  }, [ensureGraph, videoRef]);

  const seek = useCallback(
    (t: number) => {
      const v = videoRef.current;
      if (v) v.currentTime = t;
    },
    [videoRef],
  );

  const clearTimeline = useCallback(() => {
    recRef.current.clear();
    tick();
  }, [tick]);

  // Wire media element events (native controls work too).
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !url) return;
    const onPlay = () => {
      setStatus('analyzing');
      ensureGraph().catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
        setStatus('error');
      });
    };
    const onPause = () => {
      setStatus(v.ended ? 'ended' : 'paused');
      tick();
    };
    const onError = () => {
      setError('Не вдалося відтворити відео. Формат або кодек не підтримується браузером, або файл захищено DRM.');
      setStatus('error');
    };
    const onEncrypted = () => {
      v.pause();
      setError('Відео із захистом DRM не підтримується.');
      setStatus('error');
    };
    const onMeta = () => tick();
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onPause);
    v.addEventListener('error', onError);
    v.addEventListener('encrypted', onEncrypted);
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('seeked', onMeta);
    return () => {
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('ended', onPause);
      v.removeEventListener('error', onError);
      v.removeEventListener('encrypted', onEncrypted);
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('seeked', onMeta);
    };
  }, [url, videoRef, ensureGraph, tick]);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  useEffect(() => () => teardown(), [teardown]);

  return { status, error, url, file, snap, load, play, seek, clearTimeline };
}
