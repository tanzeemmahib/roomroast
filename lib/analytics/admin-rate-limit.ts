type Bucket = {
  startedAt: number;
  count: number;
  lastSeenAt: number;
};

const buckets = new Map<string, Bucket>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 30;
const MAX_BUCKETS = 200;

export function consumeAnalyticsAdminRateLimit(
  verifiedUserId: string,
  now = Date.now(),
) {
  const existing = buckets.get(verifiedUserId);
  if (!existing || now - existing.startedAt >= WINDOW_MS) {
    buckets.set(verifiedUserId, { startedAt: now, count: 1, lastSeenAt: now });
    if (buckets.size > MAX_BUCKETS) {
      const oldest = [...buckets.entries()]
        .sort((left, right) => left[1].lastSeenAt - right[1].lastSeenAt)
        .slice(0, buckets.size - MAX_BUCKETS);
      for (const [key] of oldest) buckets.delete(key);
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
  existing.lastSeenAt = now;
  if (existing.count >= MAX_REQUESTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.startedAt + WINDOW_MS - now) / 1000),
      ),
    };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetAnalyticsAdminRateLimitForTests() {
  buckets.clear();
}
