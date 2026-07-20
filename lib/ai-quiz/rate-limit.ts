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
    private readonly maxBuckets = 500,
  ) {
    if (!Number.isFinite(maxBuckets) || !Number.isInteger(maxBuckets) || maxBuckets <= 0) {
      throw new RangeError("maxBuckets must be a positive finite integer.");
    }
  }

  consume(key: string): RateLimitResult {
    const now = this.now();
    const existing = this.buckets.get(key);
    if (!existing || now - existing.startedAt >= this.windowMs) {
      this.prune(now);
      this.buckets.set(key, { startedAt: now, count: 1 });
      return { allowed: true, remaining: this.limit - 1 };
    }
    if (existing.count >= this.limit) {
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((this.windowMs - (now - existing.startedAt)) / 1_000)) };
    }
    existing.count += 1;
    return { allowed: true, remaining: this.limit - existing.count };
  }

  private prune(now: number) {
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.startedAt >= this.windowMs) this.buckets.delete(key);
    }
    while (this.buckets.size >= this.maxBuckets) {
      const oldestKey = this.buckets.keys().next().value as string | undefined;
      if (!oldestKey) break;
      this.buckets.delete(oldestKey);
    }
  }
}

export function rateLimitKeyForRequest(request: Request, trustedVercelHeaders = false) {
  const address = trustedVercelHeaders
    ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "vercel-unknown"
    : "local-development";
  let hash = 2166136261;
  for (const character of address) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `ip_${(hash >>> 0).toString(36)}`;
}

export function rateLimitKeyForUser(userId: string) {
  let hash = 2166136261;
  for (const character of userId) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `user_${(hash >>> 0).toString(36)}`;
}
