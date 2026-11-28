export type RateLimitRule = { name: string; limit: number; windowMs: number };

export type RateLimitDecision =
  { allowed: true } | { allowed: false; rule: string; retryAfterSeconds: number };

export const CHAT_RULES: RateLimitRule[] = [
  { name: 'visitor-minute', limit: 12, windowMs: 60_000 },
  { name: 'visitor-day', limit: 120, windowMs: 86_400_000 },
];

export const TENANT_RULES: RateLimitRule[] = [
  { name: 'tenant-day', limit: 1500, windowMs: 86_400_000 },
];

export const SPEECH_RULES: RateLimitRule[] = [
  { name: 'speech-minute', limit: 60, windowMs: 60_000 },
  { name: 'speech-day', limit: 1000, windowMs: 86_400_000 },
];

const MAX_TRACKED_KEYS = 20_000;
export const SWEEP_EVERY = 500;

export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private checks = 0;
  private longestWindowMs = 0;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxKeys: number = MAX_TRACKED_KEYS,
  ) {}

  get trackedKeys(): number {
    return this.hits.size;
  }

  check(key: string, rules: RateLimitRule[]): RateLimitDecision {
    const time = this.now();
    for (const rule of rules) this.longestWindowMs = Math.max(this.longestWindowMs, rule.windowMs);
    this.checks += 1;
    if (this.checks % SWEEP_EVERY === 0) this.sweep(time);

    for (const rule of rules) {
      const bucketKey = `${rule.name}:${key}`;
      const recent = (this.hits.get(bucketKey) ?? []).filter((hit) => time - hit < rule.windowMs);
      if (recent.length === 0) this.hits.delete(bucketKey);
      else this.hits.set(bucketKey, recent);
      if (recent.length >= rule.limit) {
        const oldest = recent[0] ?? time;
        return {
          allowed: false,
          rule: rule.name,
          retryAfterSeconds: Math.ceil((oldest + rule.windowMs - time) / 1000),
        };
      }
    }
    for (const rule of rules) this.record(`${rule.name}:${key}`, time);
    return { allowed: true };
  }

  private record(bucketKey: string, time: number): void {
    const existing = this.hits.get(bucketKey);
    if (existing) {
      existing.push(time);
      return;
    }
    while (this.hits.size >= this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
    this.hits.set(bucketKey, [time]);
  }

  private sweep(time: number): void {
    for (const [bucketKey, hits] of this.hits) {
      const last = hits[hits.length - 1] ?? 0;
      if (time - last >= this.longestWindowMs) this.hits.delete(bucketKey);
    }
  }
}
