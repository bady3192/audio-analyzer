/**
 * Tempo estimation: onset-strength envelope (log spectral flux) followed by
 * autocorrelation over the 60–200 BPM lag range with a mild log-Gaussian prior around 120 BPM.
 */
export interface TempoResult {
  bpm: number;
  /** 0..1, normalized autocorrelation peak height (heuristic). */
  confidence: number;
  /** True when the estimate is unreliable (short input, weak periodicity). */
  approx: boolean;
}

/** Stateful log-spectral-flux onset detector. */
export class OnsetDetector {
  private prev: Float32Array | null = null;
  constructor(private readonly gamma = 100) {}

  reset(): void {
    this.prev = null;
  }

  /** Returns the onset strength for this spectrum frame (>= 0). */
  push(mag: Float32Array): number {
    const n = mag.length;
    let flux = 0;
    if (!this.prev || this.prev.length !== n) {
      this.prev = new Float32Array(n);
      for (let k = 0; k < n; k++) this.prev[k] = Math.log1p(this.gamma * mag[k]);
      return 0;
    }
    for (let k = 1; k < n; k++) {
      const v = Math.log1p(this.gamma * mag[k]);
      const d = v - this.prev[k];
      if (d > 0) flux += d;
      this.prev[k] = v;
    }
    return flux / n;
  }
}

export interface TempoOptions {
  minBpm?: number;
  maxBpm?: number;
  /** Minimum envelope duration (s) for a non-"approx" result. */
  minDuration?: number;
}

export function estimateTempo(envelope: ArrayLike<number>, frameRate: number, opts: TempoOptions = {}): TempoResult | null {
  const minBpm = opts.minBpm ?? 60;
  const maxBpm = opts.maxBpm ?? 200;
  const minDuration = opts.minDuration ?? 8;
  const n = envelope.length;
  const minLag = Math.max(1, Math.floor((60 * frameRate) / maxBpm));
  const maxLag = Math.ceil((60 * frameRate) / minBpm);
  if (n < maxLag * 2 + 2) return null;

  // Detrend: subtract a moving average (~0.5 s), half-wave rectify.
  const win = Math.max(1, Math.round(frameRate * 0.25));
  const x = new Float64Array(n);
  let acc = 0;
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    acc += envelope[i];
    prefix[i + 1] = acc;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - win);
    const b = Math.min(n, i + win + 1);
    const mean = (prefix[b] - prefix[a]) / (b - a);
    x[i] = Math.max(0, envelope[i] - mean);
  }
  let energy = 0;
  for (let i = 0; i < n; i++) energy += x[i] * x[i];
  if (energy < 1e-12) return null;

  const ac = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    if (lag < 1) continue;
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
    ac[lag] = s / (n - lag); // unbiased
  }
  const ac0 = energy / n;

  let bestLag = -1;
  let bestScore = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * frameRate) / lag;
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 1.0, 2));
    // Reward lags whose double also correlates (metrical consistency).
    const dbl = 2 * lag < ac.length ? ac[2 * lag] : 0;
    const score = (ac[lag] + 0.5 * Math.max(0, dbl)) * prior;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  if (bestLag < 0) return null;

  // Parabolic interpolation around the peak.
  let refined = bestLag;
  const y0 = ac[bestLag - 1];
  const y1 = ac[bestLag];
  const y2 = ac[bestLag + 1];
  const denom = y0 - 2 * y1 + y2;
  if (Math.abs(denom) > 1e-12) {
    const d = (0.5 * (y0 - y2)) / denom;
    if (Math.abs(d) <= 1) refined = bestLag + d;
  }

  const bpm = (60 * frameRate) / refined;
  const confidence = Math.max(0, Math.min(1, ac[bestLag] / ac0));
  const duration = n / frameRate;
  return {
    bpm: Math.round(bpm * 10) / 10,
    confidence,
    approx: confidence < 0.3 || duration < minDuration,
  };
}
