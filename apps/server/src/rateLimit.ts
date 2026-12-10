// Rate limiting ringan in-memory (single VPS, tanpa Redis) untuk endpoint sensitif.
// Hitungan direset ketika proses restart; cukup untuk brute-force dasar per instance.
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

const CLEANUP_EVERY = 1000;
let sinceCleanup = 0;

export function hitRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (++sinceCleanup >= CLEANUP_EVERY) {
    sinceCleanup = 0;
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export function resetRateLimit(): void {
  buckets.clear();
  sinceCleanup = 0;
}
