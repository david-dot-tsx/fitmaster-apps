export type RateLimitRule = {
  /** Requests allowed per window. */
  max: number;
  windowMs: number;
};

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterMs: number };

type Bucket = { count: number; resetAt: number };

/** Above this many buckets, expired ones are swept on the next hit. */
const SWEEP_THRESHOLD = 10_000;

/**
 * Fixed-window, in-memory rate limiter.
 *
 * Kept in process memory on purpose: the backend runs as a single instance. With several
 * instances the limits would apply per instance; move the buckets to Redis then.
 */
export class FixedWindowRateLimiter {
  private buckets = new Map<string, Bucket>();

  hit(key: string, { max, windowMs }: RateLimitRule, now = Date.now()): RateLimitResult {
    if (this.buckets.size > SWEEP_THRESHOLD) {
      this.sweep(now);
    }

    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });

      return { allowed: true };
    }

    if (bucket.count >= max) {
      return { allowed: false, retryAfterMs: bucket.resetAt - now };
    }

    bucket.count += 1;

    return { allowed: true };
  }

  reset() {
    this.buckets.clear();
  }

  private sweep(now: number) {
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}

/** Process-wide limiter used by the tRPC `rateLimit` middleware. */
export const rateLimiter = new FixedWindowRateLimiter();

const MINUTE = 60 * 1000;

/**
 * Limits of the public, abuse-prone procedures.
 *
 * Keys are not only the IP: the web app calls `auth.login` and `auth.refreshToken` from its
 * Next.js server, so many users share one IP there. Login is therefore keyed by IP + email
 * (guessing one account's password), registration and refresh by IP.
 */
export const RATE_LIMITS = {
  login: { max: 10, windowMs: 15 * MINUTE },
  refreshToken: { max: 60, windowMs: MINUTE },
  register: { max: 10, windowMs: 60 * MINUTE },
} as const satisfies Record<string, RateLimitRule>;
