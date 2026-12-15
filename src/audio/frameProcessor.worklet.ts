/**
 * AudioWorklet processor: mixes input to mono, keeps a ring buffer of `frameSize` samples
 * and posts a copy of the latest frame to the main thread every `hopSize` samples.
 * Runs on the audio rendering thread, so it does no analysis itself.
 */
declare const currentTime: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}

interface ProcessorOptions {
  frameSize: number;
  hopSize: number;
}

class FrameProcessor extends AudioWorkletProcessor {
  private readonly ring: Float32Array;
  private readonly frameSize: number;
  private readonly hopSize: number;
  private writePos = 0;
  private sinceHop = 0;
  private filled = 0;
  private alive = true;

  constructor(options: { processorOptions?: Partial<ProcessorOptions> }) {
    super(options);
    this.frameSize = options.processorOptions?.frameSize ?? 2048;
    this.hopSize = options.processorOptions?.hopSize ?? 512;
    this.ring = new Float32Array(this.frameSize);
    this.port.onmessage = (e: MessageEvent) => {
      if (e.data === 'stop') this.alive = false;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    if (!this.alive) return false;
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channels = input.length;
    const len = input[0].length;
    const N = this.frameSize;
    for (let i = 0; i < len; i++) {
      let x = 0;
      for (let c = 0; c < channels; c++) x += input[c][i];
      this.ring[this.writePos] = x / channels;
      this.writePos = (this.writePos + 1) % N;
      if (this.filled < N) this.filled++;
      if (++this.sinceHop >= this.hopSize && this.filled >= N) {
        this.sinceHop = 0;
        const frame = new Float32Array(N);
        const tail = N - this.writePos;
        frame.set(this.ring.subarray(this.writePos), 0);
        frame.set(this.ring.subarray(0, this.writePos), tail);
        this.port.postMessage({ frame, time: currentTime }, [frame.buffer]);
      }
    }
    return true;
  }
}

registerProcessor('frame-processor', FrameProcessor);
