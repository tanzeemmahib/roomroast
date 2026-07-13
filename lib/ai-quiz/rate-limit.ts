export type RateLimitResult =
  | { allowed: true; remaining: number }
  | { allowed: false; retryAfterSeconds: number };

export interface QuizGenerationRateLimiter {
  consume(key: string): RateLimitResult;
}

type Bucket = { startedAt: number; count: number };

/**
 * Single-process development limiter. It is intentionally isolated behind an
 * interface and must be replaced by shared KV/Redis storage for multi-instance
 * production enforcement.
 */
export class InMemoryQuizGenerationRateLimiter implements QuizGenerationRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit = 4,
    private readonly windowMs = 10 * 60 * 1_000,
    private readonly now = () => Date.now(),
  ) {}

  consume(key: string): RateLimitResult {
    const now = this.now();
    const existing = this.buckets.get(key);
    if (!existing || now - existing.startedAt >= this.windowMs) {
      this.buckets.set(key, { startedAt: now, count: 1 });
      this.prune(now);
      return { allowed: true, remaining: this.limit - 1 };
    }
    if (existing.count >= this.limit) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((this.windowMs - (now - existing.startedAt)) / 1_000)) };
    }
    existing.count += 1;
    return { allowed: true, remaining: this.limit - existing.count };
  }

  private prune(now: number) {
    if (this.buckets.size < 500) return;
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.startedAt >= this.windowMs) this.buckets.delete(key);
    }
  }
}

export function rateLimitKeyForRequest(request: Request) {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "local-development";
  let hash = 2166136261;
  for (const character of address) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `ip_${(hash >>> 0).toString(36)}`;
}
