import { describe, expect, it } from "vitest";

import { FixedWindowRateLimiter } from "../server/rate-limit";

const RULE = { max: 3, windowMs: 1000 };

describe("FixedWindowRateLimiter", () => {
  it("allows up to max hits per window and then reports the time left", () => {
    const limiter = new FixedWindowRateLimiter();

    for (let i = 0; i < RULE.max; i++) {
      expect(limiter.hit("k", RULE, 0)).toEqual({ allowed: true });
    }

    expect(limiter.hit("k", RULE, 400)).toEqual({ allowed: false, retryAfterMs: 600 });
  });

  it("opens a new window once the previous one has expired", () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i <= RULE.max; i++) limiter.hit("k", RULE, 0);

    expect(limiter.hit("k", RULE, 1000)).toEqual({ allowed: true });
  });

  it("counts keys independently", () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i <= RULE.max; i++) limiter.hit("a", RULE, 0);

    expect(limiter.hit("b", RULE, 0)).toEqual({ allowed: true });
  });

  it("forgets every bucket on reset", () => {
    const limiter = new FixedWindowRateLimiter();
    for (let i = 0; i <= RULE.max; i++) limiter.hit("k", RULE, 0);

    limiter.reset();

    expect(limiter.hit("k", RULE, 0)).toEqual({ allowed: true });
  });
});
