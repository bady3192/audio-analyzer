export interface BrowserSupport {
  audioContext: boolean;
  audioWorklet: boolean;
  offlineAudio: boolean;
  workers: boolean;
  mediaDevices: boolean;
  secureContext: boolean;
}

export function detectSupport(): BrowserSupport {
  const w = typeof window !== 'undefined' ? window : undefined;
  return {
    audioContext: !!w && typeof w.AudioContext === 'function',
    audioWorklet: !!w && typeof w.AudioWorkletNode === 'function',
    offlineAudio: !!w && typeof w.OfflineAudioContext === 'function',
    workers: !!w && typeof w.Worker === 'function',
    mediaDevices: !!w && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function',
    secureContext: !!w && w.isSecureContext,
  };
}
