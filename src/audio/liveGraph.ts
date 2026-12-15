import workletUrl from './frameProcessor.worklet.ts?worker&url';
import { LiveChordTracker, liveFrameSize, liveHopSize, type LiveFrameResult } from './live';

export interface LiveGraph {
  tracker: LiveChordTracker;
  /** Disconnects nodes and stops the worklet. Does not close the AudioContext. */
  dispose(): void;
}

const loadedContexts = new WeakSet<BaseAudioContext>();

/**
 * Connects `source` → AudioWorklet (frame extractor) → silent sink, and runs every frame
 * through a LiveChordTracker on the main thread. Analysis per frame is ~1 ms, well within the hop.
 */
export async function createLiveGraph(
  ctx: AudioContext,
  source: AudioNode,
  includeBeta: boolean,
  onFrame: (r: LiveFrameResult, contextTime: number, frameSeconds: number) => void,
): Promise<LiveGraph> {
  if (!loadedContexts.has(ctx)) {
    await ctx.audioWorklet.addModule(workletUrl);
    loadedContexts.add(ctx);
  }
  const frameSize = liveFrameSize(ctx.sampleRate);
  const hopSize = liveHopSize(ctx.sampleRate);
  const tracker = new LiveChordTracker(ctx.sampleRate, frameSize, hopSize, { includeBeta });
  const node = new AudioWorkletNode(ctx, 'frame-processor', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    processorOptions: { frameSize, hopSize },
  });
  // A muted sink keeps the worklet in the rendering graph in every browser.
  const sink = ctx.createGain();
  sink.gain.value = 0;
  source.connect(node);
  node.connect(sink);
  sink.connect(ctx.destination);
  node.port.onmessage = (e: MessageEvent<{ frame: Float32Array; time: number }>) => {
    onFrame(tracker.process(e.data.frame), e.data.time, frameSize / ctx.sampleRate);
  };
  return {
    tracker,
    dispose() {
      node.port.onmessage = null;
      node.port.postMessage('stop');
      try {
        source.disconnect(node);
      } catch {
        /* already disconnected */
      }
      node.disconnect();
      sink.disconnect();
    },
  };
}
