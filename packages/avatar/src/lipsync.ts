export const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'] as const;
export type Viseme = (typeof VISEMES)[number];
export type VisemeWeights = Record<Viseme, number>;

export const SILENT: Readonly<VisemeWeights> = Object.freeze({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 });

const BANDS = {
  low: [250, 900],
  mid: [900, 1800],
  high: [1800, 4200],
} as const;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function bandEnergy(
  spectrum: ArrayLike<number>,
  sampleRate: number,
  [from, to]: readonly [number, number],
): number {
  const binHz = sampleRate / 2 / spectrum.length;
  const start = Math.max(0, Math.floor(from / binHz));
  const end = Math.min(spectrum.length - 1, Math.ceil(to / binHz));
  let sum = 0;
  for (let index = start; index <= end; index++) sum += spectrum[index] ?? 0;
  return sum / Math.max(1, end - start + 1);
}

export function visemesFromSpectrum(
  spectrum: ArrayLike<number> | null,
  sampleRate: number,
  level: number,
): VisemeWeights {
  const open = clamp01(level);
  if (open < 0.04) return { ...SILENT };
  if (!spectrum) return { aa: open * 0.7, ih: 0, ou: 0, ee: 0, oh: open * 0.3 };

  const low = bandEnergy(spectrum, sampleRate, BANDS.low);
  const mid = bandEnergy(spectrum, sampleRate, BANDS.mid);
  const high = bandEnergy(spectrum, sampleRate, BANDS.high);
  const total = low + mid + high;
  if (total < 1) return { aa: open * 0.6, ih: 0, ou: 0, ee: 0, oh: open * 0.2 };

  const rLow = low / total;
  const rHigh = high / total;
  const raw: VisemeWeights = {
    aa: clamp01((rLow - 0.33) * 2.2 + 0.25),
    ee: clamp01((rHigh - 0.24) * 3),
    ih: clamp01((rHigh - 0.18) * 2) * 0.6,
    oh: clamp01((0.42 - rHigh) * 2) * clamp01(rLow * 1.6) * 0.8,
    ou: clamp01((0.3 - rHigh) * 2.5) * 0.7,
  };
  const peak = Math.max(...VISEMES.map((viseme) => raw[viseme]), 0.001);
  return Object.fromEntries(
    VISEMES.map((viseme) => [viseme, clamp01((raw[viseme] / peak) * open)]),
  ) as VisemeWeights;
}

export function smoothVisemes(
  current: VisemeWeights,
  target: VisemeWeights,
  deltaSeconds: number,
  speed = 18,
): VisemeWeights {
  const t = 1 - Math.exp(-speed * deltaSeconds);
  return Object.fromEntries(
    VISEMES.map((viseme) => [viseme, current[viseme] + (target[viseme] - current[viseme]) * t]),
  ) as VisemeWeights;
}

export function dominantViseme(weights: VisemeWeights): Viseme | null {
  let best: Viseme | null = null;
  let value = 0.05;
  for (const viseme of VISEMES) {
    if (weights[viseme] > value) {
      value = weights[viseme];
      best = viseme;
    }
  }
  return best;
}
