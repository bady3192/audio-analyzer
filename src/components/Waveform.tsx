import { useEffect, useRef } from 'react';
import type { Peaks } from '../hooks/useFileAnalysis';

interface WaveformProps {
  peaks: Peaks;
  duration: number;
  currentTime?: number;
  onSeek?: (t: number) => void;
}

/** Static waveform (min/max peaks) with a playhead; click or arrow keys to seek. */
export function Waveform({ peaks, duration, currentTime = 0, onSeek }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const g = canvas.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const styles = getComputedStyle(canvas);
      g.fillStyle = styles.getPropertyValue('--wave').trim() || '#38bdf8';
      const n = peaks.min.length;
      const mid = h / 2;
      for (let x = 0; x < w; x++) {
        const i = Math.floor((x / w) * n);
        const top = mid - peaks.max[i] * mid * 0.95;
        const bot = mid - peaks.min[i] * mid * 0.95;
        g.fillRect(x, top, 1, Math.max(1, bot - top));
      }
      if (duration > 0) {
        g.fillStyle = styles.getPropertyValue('--playhead').trim() || '#f43f5e';
        g.fillRect(Math.round((currentTime / duration) * w), 0, 2, h);
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [peaks, duration, currentTime]);

  return (
    <canvas
      ref={canvasRef}
      className="waveform"
      role="slider"
      tabIndex={0}
      aria-label="Хвильова форма. Клацніть, щоб перейти до моменту"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(currentTime)}
      onClick={(e) => {
        if (!onSeek || duration <= 0) return;
        const r = e.currentTarget.getBoundingClientRect();
        onSeek(((e.clientX - r.left) / r.width) * duration);
      }}
      onKeyDown={(e) => {
        if (!onSeek) return;
        if (e.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + 5));
        if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 5));
      }}
    />
  );
}

/** Signal level meter (RMS → dBFS, -60..0). */
export function LevelMeter({ level }: { level: number }) {
  const db = 20 * Math.log10(level + 1e-9);
  const frac = Math.max(0, Math.min(1, (db + 60) / 60));
  return (
    <div className="meter" role="meter" aria-label="Рівень сигналу" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(-60, db))}>
      <div className="meter__fill" style={{ width: `${frac * 100}%` }} />
      <span className="meter__text">{db > -60 ? `${Math.round(db)} dB` : '−∞ dB'}</span>
    </div>
  );
}
