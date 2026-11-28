import { describe, expect, it } from 'vitest';
import { SILENT, dominantViseme, smoothVisemes, visemesFromSpectrum } from './lipsync';

const SAMPLE_RATE = 48_000;
const BINS = 256;

function spectrum(peaks: [hz: number, amplitude: number][]): Uint8Array {
  const data = new Uint8Array(BINS);
  const binHz = SAMPLE_RATE / 2 / BINS;
  for (const [hz, amplitude] of peaks) {
    const center = Math.round(hz / binHz);
    for (let offset = -3; offset <= 3; offset++) {
      const index = center + offset;
      if (index >= 0 && index < BINS)
        data[index] = Math.max(data[index] ?? 0, amplitude - Math.abs(offset) * 20);
    }
  }
  return data;
}

describe('visemesFromSpectrum', () => {
  it('keeps the mouth closed in silence', () => {
    expect(visemesFromSpectrum(spectrum([[700, 200]]), SAMPLE_RATE, 0.01)).toEqual(SILENT);
  });

  it('opens wide for low, strong vowels like "a"', () => {
    const weights = visemesFromSpectrum(
      spectrum([
        [700, 220],
        [1200, 150],
      ]),
      SAMPLE_RATE,
      0.8,
    );
    expect(dominantViseme(weights)).toBe('aa');
  });

  it('spreads the lips for bright vowels like "e"', () => {
    const weights = visemesFromSpectrum(
      spectrum([
        [400, 120],
        [2400, 230],
        [3200, 200],
      ]),
      SAMPLE_RATE,
      0.8,
    );
    expect(dominantViseme(weights)).toBe('ee');
  });

  it('scales every viseme by loudness', () => {
    const quiet = visemesFromSpectrum(spectrum([[700, 220]]), SAMPLE_RATE, 0.2);
    const loud = visemesFromSpectrum(spectrum([[700, 220]]), SAMPLE_RATE, 0.9);
    expect(loud.aa).toBeGreaterThan(quiet.aa);
    expect(Math.max(...Object.values(loud))).toBeLessThanOrEqual(1);
  });

  it('still moves the mouth when only loudness is known', () => {
    expect(visemesFromSpectrum(null, SAMPLE_RATE, 0.5).aa).toBeGreaterThan(0);
  });
});

describe('smoothVisemes', () => {
  it('moves toward the target without overshooting', () => {
    const next = smoothVisemes({ ...SILENT }, { ...SILENT, aa: 1 }, 1 / 60);
    expect(next.aa).toBeGreaterThan(0);
    expect(next.aa).toBeLessThan(1);
  });
});
