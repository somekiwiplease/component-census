/**
 * rate-limit.ts
 * In-memory limits. Reset on server restart (fine for a single self-hosted instance;
 * use a shared store such as Redis if you run several).
 *
 * - createRateLimiter: sliding window of N requests per key per window.
 * - claimBrowserSlot: caps how many headless browsers run at once, across scans and PDFs.
 */

import type { NextRequest } from 'next/server';

const MAX_KEYS = 10_000;

export function createRateLimiter(maxRequests: number, windowMs: number) {
  const store = new Map<string, number[]>();

  function prune(now: number) {
    for (const [key, stamps] of store) {
      if (stamps.every((t) => now - t >= windowMs)) store.delete(key);
    }
  }

  return {
    /** Records the request and returns true if it should be blocked. */
    isLimited(key: string): boolean {
      const now = Date.now();
      if (store.size > MAX_KEYS) prune(now);
      const stamps = (store.get(key) ?? []).filter((t) => now - t < windowMs);
      if (stamps.length >= maxRequests) {
        store.set(key, stamps);
        return true;
      }
      stamps.push(now);
      store.set(key, stamps);
      return false;
    },
    /** Seconds until the oldest request in the window expires. */
    retryAfter(key: string): number {
      const stamps = store.get(key);
      if (!stamps?.length) return 0;
      return Math.max(1, Math.ceil((windowMs - (Date.now() - Math.min(...stamps))) / 1_000));
    },
  };
}

/** Scans: 5 per client per minute. */
export const scanLimiter = createRateLimiter(5, 60_000);
/** PDF exports: 6 per client per minute. */
export const pdfLimiter = createRateLimiter(6, 60_000);

// ─── Concurrency ─────────────────────────────────────────────────────────────

const MAX_BROWSERS = Math.max(1, Number(process.env.MAX_CONCURRENT_BROWSERS) || 2);
let activeBrowsers = 0;

/** Claim a browser slot. Returns a release function, or null if all slots are busy. */
export function claimBrowserSlot(): (() => void) | null {
  if (activeBrowsers >= MAX_BROWSERS) return null;
  activeBrowsers++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeBrowsers--;
  };
}

// ─── Client identity ─────────────────────────────────────────────────────────

const TRUST_PROXY_HEADERS = process.env.TRUST_PROXY_HEADERS === 'true';

/**
 * Who is asking. Forwarded headers are only trusted when TRUST_PROXY_HEADERS=true,
 * and then only the right-most X-Forwarded-For entry, which is the one your own
 * proxy appended; entries further left are supplied by the client and can be faked.
 * Without a trusted proxy every request shares one key, so limits apply globally.
 */
export function clientKey(req: NextRequest): string {
  if (!TRUST_PROXY_HEADERS) return 'global';
  const forwarded = req.headers.get('x-forwarded-for');
  const last = forwarded?.split(',').map((s) => s.trim()).filter(Boolean).pop();
  return last || 'unknown';
}

/** Report IDs are UUID v4; reject anything else before touching the database. */
export function isReportId(id: unknown): id is string {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}
