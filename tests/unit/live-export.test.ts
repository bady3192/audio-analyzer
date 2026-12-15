import { describe, expect, it } from 'vitest';
import { LiveChordTracker } from '../../src/audio/live';
import { TimelineRecorder, mergeShortSegments } from '../../src/audio/segments';
import { buildPayload, toCSV, toJSON } from '../../src/audio/export';
import { chordProgression } from '../fixtures/synth';

describe('LiveChordTracker', () => {
  it('tracks chords frame by frame at 48 kHz', () => {
    const sr = 48000;
    const frameSize = 4096;
    const hop = 1024;
    const audio = chordProgression(['C', 'G', 'Am', 'F'], 2, sr);
    const tracker = new LiveChordTracker(sr, frameSize, hop);
    const rec = new TimelineRecorder(0.1);
    for (let end = frameSize; end <= audio.length; end += hop) {
      const r = tracker.process(audio.slice(end - frameSize, end));
      rec.add((end - frameSize / 2) / sr, r.chord, r.confidence);
    }
    const segs = mergeShortSegments(rec.segments(), 0.3);
    const chordAt = (t: number) => segs.find((s) => s.start <= t && t < s.end)?.chord;
    expect([1, 3, 5, 7].map(chordAt)).toEqual(['C', 'G', 'Am', 'F']);
    expect(tracker.key()).not.toBeNull();
  });

  it('reports N for silence', () => {
    const tracker = new LiveChordTracker(48000, 4096, 1024);
    let last = '';
    for (let i = 0; i < 10; i++) last = tracker.process(new Float32Array(4096)).chord;
    expect(last).toBe('N');
  });
});

describe('TimelineRecorder', () => {
  it('overwrites bins when the same media time is observed again (seek back)', () => {
    const rec = new TimelineRecorder(0.1);
    for (let t = 0; t < 1; t += 0.1) rec.add(t + 0.01, 'C', 0.8);
    for (let t = 0.5; t < 1; t += 0.1) rec.add(t + 0.01, 'G', 0.7);
    const segs = rec.segments();
    expect(segs.map((s) => s.chord)).toEqual(['C', 'G']);
    expect(segs[0].end).toBeCloseTo(0.5, 5);
  });
});

describe('export', () => {
  const segments = [
    { start: 0, end: 1.5, chord: 'C', confidence: 0.9 },
    { start: 1.5, end: 3, chord: 'Am', confidence: 0.75 },
  ];

  it('JSON contains segments, key and bpm', () => {
    const json = JSON.parse(
      toJSON(
        buildPayload({ type: 'audio', name: 'x.wav' }, segments, { tonic: 0, mode: 'major', label: 'C major', correlation: 0.9, confidence: 0.7 }, { bpm: 120, confidence: 0.6, approx: false }),
      ),
    );
    expect(json.segments).toEqual(segments);
    expect(json.key).toBe('C major');
    expect(json.bpm).toBe(120);
    expect(json.bpmApprox).toBe(false);
  });

  it('CSV has a header and one row per segment', () => {
    expect(toCSV(segments)).toBe('start,end,chord,confidence\n0.000,1.500,C,0.900\n1.500,3.000,Am,0.750\n');
  });
});
