/**
 * rate-limit.ts
 * Simple in-memory rate limiter. Resets on server restart (fine for self-hosted).
 * Uses a sliding window — each IP gets MAX_REQUESTS per WINDOW_MS.
 */

const WINDOW_MS      = 60_000; // 1 minute
const MAX_REQUESTS   = 5;      // scans per IP per minute

interface Window { timestamps: number[] }

const store = new Map<string, Window>();

/** Returns true if the request should be blocked. */
export function isRateLimited(ip: string): boolean {
  const now   = Date.now();
  const entry = store.get(ip) ?? { timestamps: [] };

  // Slide the window — drop timestamps older than WINDOW_MS
  entry.timestamps = entry.timestamps.filter((t) => now - t < WINDOW_MS);

  if (entry.timestamps.length >= MAX_REQUESTS) {
    store.set(ip, entry);
    return true; // over limit
  }

  entry.timestamps.push(now);
  store.set(ip, entry);
  return false;
}

/** How many seconds until the oldest request in the window expires. */
export function retryAfterSeconds(ip: string): number {
  const now   = Date.now();
  const entry = store.get(ip);
  if (!entry || entry.timestamps.length === 0) return 0;
  const oldest = Math.min(...entry.timestamps);
  return Math.ceil((WINDOW_MS - (now - oldest)) / 1_000);
}
