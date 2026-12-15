import { analyzeSamples, type AnalysisOptions, type AnalysisResult } from '../audio/analyzer';

export type WorkerRequest = { samples: Float32Array; sampleRate: number; options: AnalysisOptions };
export type WorkerResponse =
  | { type: 'progress'; progress: number }
  | { type: 'result'; result: AnalysisResult }
  | { type: 'error'; message: string };

const scope = self as unknown as {
  postMessage(msg: WorkerResponse): void;
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
};

scope.onmessage = (e) => {
  const { samples, sampleRate, options } = e.data;
  try {
    let last = -1;
    const result = analyzeSamples(samples, sampleRate, options, (p) => {
      const rounded = Math.round(p * 100);
      if (rounded !== last) {
        last = rounded;
        scope.postMessage({ type: 'progress', progress: p });
      }
    });
    scope.postMessage({ type: 'result', result });
  } catch (err) {
    scope.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
