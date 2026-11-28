import { describe, expect, it } from 'vitest';
import type { UsageRecord } from './usage';
import { sampleUsage, summarizeUsage } from './usage';

const NOW = new Date('2026-11-28T12:00:00Z');

function record(
  at: string,
  latencyMs: number,
  missingInfo = false,
  provider = 'groq',
): UsageRecord {
  return {
    tenantId: 't',
    at,
    provider,
    model: 'm',
    inputTokens: 1000,
    outputTokens: 100,
    latencyMs,
    firstTokenMs: latencyMs / 2,
    costUsd: 0.001,
    missingInfo,
    sample: false,
  };
}

describe('usage summary', () => {
  it('computes percentiles, missing rate and cost over the window', () => {
    const records = [100, 200, 300, 400, 1000].map((latency, index) =>
      record(`2026-11-28T0${String(index)}:00:00Z`, latency, index === 0),
    );
    const summary = summarizeUsage(records, NOW);
    expect(summary.questions).toBe(5);
    expect(summary.latencyP50).toBe(300);
    expect(summary.latencyP95).toBe(1000);
    expect(summary.missingRate).toBeCloseTo(0.2);
    expect(summary.costUsd).toBeCloseTo(0.005);
    expect(summary.daily.at(-1)).toEqual({ day: '2026-11-28', questions: 5, missing: 1 });
  });

  it('ignores records outside the window and ranks providers', () => {
    const records = [
      record('2026-10-01T00:00:00Z', 100),
      record('2026-11-27T10:00:00Z', 100, false, 'workers-ai'),
      record('2026-11-28T10:00:00Z', 100),
    ];
    const summary = summarizeUsage(records, NOW);
    expect(summary.questions).toBe(2);
    expect(summary.providers.map((entry) => [entry.provider, entry.share])).toEqual([
      ['workers-ai', 0.5],
      ['groq', 0.5],
    ]);
  });

  it('generates deterministic, clearly marked sample history', () => {
    const first = sampleUsage('t', 7, NOW);
    expect(first).toEqual(sampleUsage('t', 7, NOW));
    expect(first.every((entry) => entry.sample && entry.costUsd === 0)).toBe(true);
    expect(summarizeUsage(first, NOW).daily.every((day) => day.questions > 0)).toBe(true);
  });
});
