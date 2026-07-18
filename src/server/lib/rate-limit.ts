import { HttpError } from './errors';

// TODO Phase 8: durable rate limit. This one is per-instance memory — it
// resets on every deploy and cold start and is not shared across serverless
// instances. Enough to blunt naive brute force until then.

const WINDOW_MS = 60_000;
const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit = 10): void {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    throw new HttpError(429, 'Too many attempts. Wait a minute and try again.');
  }
  recent.push(now);
  buckets.set(key, recent);

  if (buckets.size > 10_000) {
    for (const [k, hits] of buckets) {
      if (hits.every((t) => now - t >= WINDOW_MS)) buckets.delete(k);
    }
  }
}

export function clientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
}
