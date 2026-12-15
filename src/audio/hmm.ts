/**
 * Chord-sequence smoothing with a simple ergodic HMM:
 * P(stay) = selfProb, P(switch to any other state) = (1 - selfProb) / (K - 1).
 * Emissions are given as log-likelihoods (any per-frame offset is fine).
 * Because switching is uniform, each Viterbi step is O(K) instead of O(K²).
 */
export function viterbi(logEmissions: Float32Array[], selfProb = 0.9): Int32Array {
  const T = logEmissions.length;
  const path = new Int32Array(T);
  if (T === 0) return path;
  const K = logEmissions[0].length;
  if (K === 1) return path;
  const logStay = Math.log(selfProb);
  const logSwitch = Math.log((1 - selfProb) / (K - 1));

  let delta = Float64Array.from(logEmissions[0]);
  let next = new Float64Array(K);
  const back: Int32Array[] = new Array(T);
  back[0] = new Int32Array(K).fill(-1);

  for (let t = 1; t < T; t++) {
    // Best and second-best previous state, so "switch from best" excludes self.
    let best = 0;
    let second = -1;
    for (let j = 1; j < K; j++) {
      if (delta[j] > delta[best]) {
        second = best;
        best = j;
      } else if (second === -1 || delta[j] > delta[second]) {
        second = j;
      }
    }
    const bp = new Int32Array(K);
    const em = logEmissions[t];
    for (let i = 0; i < K; i++) {
      const stay = delta[i] + logStay;
      const from = i === best ? second : best;
      const sw = delta[from] + logSwitch;
      if (stay >= sw) {
        next[i] = stay + em[i];
        bp[i] = i;
      } else {
        next[i] = sw + em[i];
        bp[i] = from;
      }
    }
    back[t] = bp;
    const tmp = delta;
    delta = next;
    next = tmp;
  }

  let last = 0;
  for (let i = 1; i < K; i++) if (delta[i] > delta[last]) last = i;
  path[T - 1] = last;
  for (let t = T - 1; t > 0; t--) path[t - 1] = back[t][path[t]];
  return path;
}

/**
 * Causal (online) variant for live input: max-product forward recursion,
 * returning the current most likely state after each frame. No look-ahead,
 * so latency is one frame; `selfProb` trades stability against responsiveness.
 */
export class OnlineViterbi {
  private delta: Float64Array | null = null;
  private readonly logStay: number;
  private readonly logSwitch: number;

  constructor(
    readonly numStates: number,
    selfProb = 0.85,
  ) {
    this.logStay = Math.log(selfProb);
    this.logSwitch = Math.log((1 - selfProb) / Math.max(1, numStates - 1));
  }

  reset(): void {
    this.delta = null;
  }

  step(logEmission: Float32Array): number {
    const K = this.numStates;
    if (!this.delta) {
      this.delta = Float64Array.from(logEmission);
    } else {
      const d = this.delta;
      let best = 0;
      let second = -1;
      for (let j = 1; j < K; j++) {
        if (d[j] > d[best]) {
          second = best;
          best = j;
        } else if (second === -1 || d[j] > d[second]) {
          second = j;
        }
      }
      const bestVal = d[best];
      const secondVal = second >= 0 ? d[second] : -Infinity;
      for (let i = 0; i < K; i++) {
        const stay = d[i] + this.logStay;
        const sw = (i === best ? secondVal : bestVal) + this.logSwitch;
        d[i] = Math.max(stay, sw) + logEmission[i];
      }
    }
    // Normalize to avoid drifting towards -Infinity.
    const d = this.delta;
    let arg = 0;
    for (let i = 1; i < K; i++) if (d[i] > d[arg]) arg = i;
    const m = d[arg];
    for (let i = 0; i < K; i++) d[i] -= m;
    return arg;
  }
}
