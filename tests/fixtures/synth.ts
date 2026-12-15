/**
 * Deterministic synthetic audio fixtures (generated in code, no third-party recordings).
 */
export const SR = 22050;

export const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Harmonic tone (fundamental + decaying partials) to resemble a real instrument a bit. */
export function addTone(buf: Float32Array, sr: number, midi: number, start: number, dur: number, amp = 0.15): void {
  const f0 = midiToHz(midi);
  const s0 = Math.floor(start * sr);
  const n = Math.floor(dur * sr);
  for (let h = 1; h <= 4; h++) {
    const f = f0 * h;
    if (f > sr / 2) break;
    const a = amp / h;
    const w = (2 * Math.PI * f) / sr;
    for (let i = 0; i < n && s0 + i < buf.length; i++) {
      const env = Math.min(1, i / (0.01 * sr)) * Math.min(1, (n - i) / (0.02 * sr));
      buf[s0 + i] += a * env * Math.sin(w * i);
    }
  }
}

/** Triad/seventh chord voicings as MIDI notes. */
export const CHORDS: Record<string, number[]> = {
  C: [48, 60, 64, 67],
  G: [43, 59, 62, 67],
  Am: [45, 60, 64, 69],
  F: [41, 60, 65, 69],
  Dm: [50, 62, 65, 69],
  Em: [40, 59, 64, 67],
  E: [40, 56, 59, 64],
};

export function chordProgression(names: string[], secondsEach: number, sr = SR): Float32Array {
  const buf = new Float32Array(Math.ceil(names.length * secondsEach * sr));
  names.forEach((name, i) => {
    for (const m of CHORDS[name]) addTone(buf, sr, m, i * secondsEach, secondsEach);
  });
  return buf;
}

/** Click track: short decaying noise bursts at `bpm`. Seeded PRNG for determinism. */
export function clickTrack(bpm: number, seconds: number, sr = SR): Float32Array {
  const buf = new Float32Array(Math.ceil(seconds * sr));
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff - 0.5;
  };
  const period = 60 / bpm;
  for (let t = 0; t < seconds; t += period) {
    const s0 = Math.floor(t * sr);
    const len = Math.floor(0.03 * sr);
    for (let i = 0; i < len && s0 + i < buf.length; i++) buf[s0 + i] += rand() * Math.exp(-i / (0.005 * sr));
  }
  return buf;
}

/** Encodes mono float samples as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sr: number): Uint8Array {
  const dataLen = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataLen, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, dataLen, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}
