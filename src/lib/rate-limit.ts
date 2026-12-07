import type { NextRequest } from "next/server";

interface Bucket {
  failures: number;
  firstFailureAt: number;
  blockedUntil: number;
}

const MAX_FAILED_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
export const MAX_BUCKETS = 10_000;
const buckets = new Map<string, Bucket>();

function pruneBucketsIfNeeded(now: number): void {
  if (buckets.size < MAX_BUCKETS) return;
  for (const [k, v] of buckets.entries()) {
    if (now - v.firstFailureAt > WINDOW_MS && v.blockedUntil <= now) {
      buckets.delete(k);
    }
  }
  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

export function getRateLimitBucketCount(): number {
  return buckets.size;
}

export function getClientIp(req: NextRequest): string {
  if (process.env.TRUST_PROXY === "true") {
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd) {
      const first = fwd.split(",")[0]?.trim();
      if (first) return first;
    }
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }
  return "local";
}

export function makeLoginRateKey(username: string, ip: string): string {
  return `${username.trim().toLowerCase()}::${ip}`;
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket) return { allowed: true, retryAfterSeconds: 0 };

  if (bucket.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.blockedUntil - now) / 1000)),
    };
  }

  if (now - bucket.firstFailureAt > WINDOW_MS) {
    buckets.delete(key);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || now - existing.firstFailureAt > WINDOW_MS) {
    pruneBucketsIfNeeded(now);
    buckets.set(key, { failures: 1, firstFailureAt: now, blockedUntil: 0 });
    return;
  }

  existing.failures += 1;
  if (existing.failures >= MAX_FAILED_ATTEMPTS) {
    existing.blockedUntil = now + WINDOW_MS;
  }
}

export function clearLoginFailures(key: string): void {
  buckets.delete(key);
}

export function resetAllLoginRateLimits(): void {
  buckets.clear();
}
