import { describe, expect, it } from 'vitest';
import { RateLimiter, SWEEP_EVERY } from './rate-limiter';

const RULE = [{ name: 'minute', limit: 2, windowMs: 60_000 }];

describe('RateLimiter', () => {
  it('blocks a client after the limit and lets it back in when the window passes', () => {
    let now = 0;
    const limiter = new RateLimiter(() => now);
    expect(limiter.check('1.1.1.1', RULE).allowed).toBe(true);
    expect(limiter.check('1.1.1.1', RULE).allowed).toBe(true);
    expect(limiter.check('1.1.1.1', RULE)).toMatchObject({ allowed: false, retryAfterSeconds: 60 });
    now = 60_001;
    expect(limiter.check('1.1.1.1', RULE).allowed).toBe(true);
  });

  it('never keeps more clients in memory than its cap', () => {
    const limiter = new RateLimiter(() => 0, 100);
    for (let index = 0; index < 5_000; index++) limiter.check(`10.0.${String(index)}`, RULE);
    expect(limiter.trackedKeys).toBeLessThanOrEqual(100);
  });

  it('forgets clients whose requests have all expired', () => {
    let now = 0;
    const limiter = new RateLimiter(() => now);
    limiter.check('2.2.2.2', RULE);
    now = 120_000;
    for (let index = 0; index < SWEEP_EVERY; index++) limiter.check('3.3.3.3', RULE);
    expect(limiter.trackedKeys).toBe(1);
  });
});
