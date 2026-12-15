import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnalysisResult } from '../audio/analyzer';
import type { WorkerRequest, WorkerResponse } from '../workers/analysis.worker';

export type FileStatus = 'idle' | 'decoding' | 'analyzing' | 'done' | 'error' | 'cancelled';

export interface Peaks {
  min: Float32Array;
  max: Float32Array;
}

/** Analysis sample rate: enough for chroma up to ~C7 and onset detection, 2× cheaper than 44.1 kHz. */
export const ANALYSIS_SR = 22050;

export function computePeaks(samples: Float32Array, buckets = 1200): Peaks {
  const min = new Float32Array(buckets);
  const max = new Float32Array(buckets);
  const per = samples.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let lo = 0;
    let hi = 0;
    const end = Math.min(samples.length, Math.floor((b + 1) * per));
    for (let i = Math.floor(b * per); i < end; i++) {
      const x = samples[i];
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    min[b] = lo;
    max[b] = hi;
  }
  return { min, max };
}

/** Decodes any browser-supported audio (or the audio track of a video) to mono at ANALYSIS_SR. */
export async function decodeToMono(data: ArrayBuffer): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, ANALYSIS_SR);
  const buf = await ctx.decodeAudioData(data);
  const n = buf.length;
  const out = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] += ch[i];
  }
  if (buf.numberOfChannels > 1) for (let i = 0; i < n; i++) out[i] /= buf.numberOfChannels;
  return out;
}

export function useFileAnalysis(includeBeta: boolean) {
  const [status, setStatus] = useState<FileStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const runIdRef = useRef(0);

  const stopWorker = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  const run = useCallback(
    async (f: File) => {
      stopWorker();
      const runId = ++runIdRef.current;
      setError(null);
      setResult(null);
      setPeaks(null);
      setProgress(0);
      setStatus('decoding');
      try {
        const samples = await decodeToMono(await f.arrayBuffer());
        if (runId !== runIdRef.current) return;
        if (samples.length === 0) throw new Error('Файл не містить аудіо.');
        setPeaks(computePeaks(samples));
        setStatus('analyzing');
        const worker = new Worker(new URL('../workers/analysis.worker.ts', import.meta.url), { type: 'module' });
        workerRef.current = worker;
        worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
          if (runId !== runIdRef.current) return;
          const msg = e.data;
          if (msg.type === 'progress') setProgress(msg.progress);
          else if (msg.type === 'result') {
            setResult(msg.result);
            setProgress(1);
            setStatus('done');
            stopWorker();
          } else {
            setError(msg.message);
            setStatus('error');
            stopWorker();
          }
        };
        worker.onerror = (e) => {
          if (runId !== runIdRef.current) return;
          setError(e.message || 'Помилка обчислювального потоку.');
          setStatus('error');
          stopWorker();
        };
        const req: WorkerRequest = { samples, sampleRate: ANALYSIS_SR, options: { includeBeta } };
        worker.postMessage(req, [samples.buffer]);
      } catch (err) {
        if (runId !== runIdRef.current) return;
        const msg = err instanceof Error ? err.message : String(err);
        setError(err instanceof DOMException && err.name === 'EncodingError' ? 'Браузер не може декодувати цей формат.' : msg);
        setStatus('error');
      }
    },
    [includeBeta, stopWorker],
  );

  const analyze = useCallback(
    (f: File) => {
      setFile(f);
      setFileUrl(URL.createObjectURL(f));
      void run(f);
    },
    [run],
  );

  const reanalyze = useCallback(() => {
    if (file) void run(file);
  }, [file, run]);

  const cancel = useCallback(() => {
    runIdRef.current++;
    stopWorker();
    setStatus('cancelled');
  }, [stopWorker]);

  useEffect(
    () => () => {
      runIdRef.current++;
      stopWorker();
    },
    [stopWorker],
  );
  useEffect(() => () => {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
  }, [fileUrl]);

  return { status, progress, result, peaks, error, file, fileUrl, analyze, reanalyze, cancel };
}
