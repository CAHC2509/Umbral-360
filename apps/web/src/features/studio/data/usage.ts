export type UsageRecord = {
  tenantId: string;
  at: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  firstTokenMs: number;
  costUsd: number;
  missingInfo: boolean;
  sample: boolean;
};

export type DailyUsage = { day: string; questions: number; missing: number };

export type UsageSummary = {
  questions: number;
  latencyP50: number;
  latencyP95: number;
  firstTokenP50: number;
  missingRate: number;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  daily: DailyUsage[];
  providers: { provider: string; questions: number; share: number }[];
  hasSamples: boolean;
};

const SAMPLE_DAYS = 14;
const DAY_MS = 86_400_000;

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

export function sampleUsage(tenantId: string, seed: number, now: Date): UsageRecord[] {
  const random = seededRandom(seed);
  const records: UsageRecord[] = [];
  for (let offset = SAMPLE_DAYS - 1; offset >= 0; offset--) {
    const dayStart = Math.floor(now.getTime() / DAY_MS) * DAY_MS - offset * DAY_MS;
    const weekend = [0, 6].includes(new Date(dayStart).getUTCDay());
    const questions = Math.round((weekend ? 26 : 14) + random() * 18);
    for (let index = 0; index < questions; index++) {
      const roll = random();
      const provider = roll < 0.86 ? 'groq' : roll < 0.96 ? 'workers-ai' : 'local';
      const firstTokenMs = Math.round(240 + random() * 520 + (provider === 'workers-ai' ? 300 : 0));
      records.push({
        tenantId,
        at: new Date(dayStart + Math.floor(random() * DAY_MS)).toISOString(),
        provider,
        model:
          provider === 'groq'
            ? 'openai/gpt-oss-120b'
            : provider === 'workers-ai'
              ? '@cf/openai/gpt-oss-20b'
              : 'umbral-catalog-rules-v1',
        inputTokens: Math.round(1100 + random() * 900),
        outputTokens: Math.round(60 + random() * 90),
        latencyMs: firstTokenMs + Math.round(350 + random() * 900),
        firstTokenMs,
        costUsd: 0,
        missingInfo: random() < 0.13,
        sample: true,
      });
    }
  }
  return records;
}

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))] ?? 0;
}

export function summarizeUsage(
  records: UsageRecord[],
  now: Date,
  days = SAMPLE_DAYS,
): UsageSummary {
  const from = Math.floor(now.getTime() / DAY_MS) * DAY_MS - (days - 1) * DAY_MS;
  const inRange = records.filter((record) => Date.parse(record.at) >= from);
  const daily: DailyUsage[] = Array.from({ length: days }, (_, index) => ({
    day: new Date(from + index * DAY_MS).toISOString().slice(0, 10),
    questions: 0,
    missing: 0,
  }));
  const providers = new Map<string, number>();
  for (const record of inRange) {
    const bucket = daily[Math.floor((Date.parse(record.at) - from) / DAY_MS)];
    if (bucket) {
      bucket.questions++;
      if (record.missingInfo) bucket.missing++;
    }
    providers.set(record.provider, (providers.get(record.provider) ?? 0) + 1);
  }
  const total = inRange.length;
  return {
    questions: total,
    latencyP50: percentile(
      inRange.map((record) => record.latencyMs),
      0.5,
    ),
    latencyP95: percentile(
      inRange.map((record) => record.latencyMs),
      0.95,
    ),
    firstTokenP50: percentile(
      inRange.map((record) => record.firstTokenMs),
      0.5,
    ),
    missingRate: total ? inRange.filter((record) => record.missingInfo).length / total : 0,
    costUsd: inRange.reduce((sum, record) => sum + record.costUsd, 0),
    inputTokens: inRange.reduce((sum, record) => sum + record.inputTokens, 0),
    outputTokens: inRange.reduce((sum, record) => sum + record.outputTokens, 0),
    daily,
    providers: [...providers.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([provider, questions]) => ({
        provider,
        questions,
        share: total ? questions / total : 0,
      })),
    hasSamples: inRange.some((record) => record.sample),
  };
}
