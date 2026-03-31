/**
 * POST /api/scan
 * Validates the URL, rate-limits by IP, runs the Playwright scanner,
 * persists the report, and returns the full ReportData as JSON.
 */

import { NextRequest, NextResponse } from 'next/server';
import { validateUrl, resolvesToPrivateOrReservedIp } from '@/lib/validate-url';
import { scanPage }           from '@/lib/scanner';
import { saveReport }         from '@/lib/db';
import { isRateLimited, retryAfterSeconds } from '@/lib/rate-limit';

// Tell Next.js this route may take a while (Vercel: max function duration)
export const maxDuration = 60; // seconds

// ─── Helpers ─────────────────────────────────────────────────────────────────

const TRUST_PROXY_HEADERS = process.env.TRUST_PROXY_HEADERS === 'true';

/** Resolve client IP conservatively; forwarded headers are opt-in only. */
function getClientIp(req: NextRequest): string {
  if (TRUST_PROXY_HEADERS) {
    return (
      req.headers.get('x-real-ip') ??
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
      '127.0.0.1'
    );
  }
  return '127.0.0.1';
}

/** Add hardened security headers to every response from this route. */
function withSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);

  // ── Rate limiting ─────────────────────────────────────────────
  if (isRateLimited(ip)) {
    const retry = retryAfterSeconds(ip);
    return withSecurityHeaders(
      NextResponse.json(
        { error: `Too many scans. Please wait ${retry}s before trying again.` },
        {
          status: 429,
          headers: { 'Retry-After': String(retry) },
        }
      )
    );
  }

  // ── Body size guard ───────────────────────────────────────────
  const contentLength = req.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > 4_096) {
    return withSecurityHeaders(
      NextResponse.json({ error: 'Request body is too large.' }, { status: 413 })
    );
  }

  // ── Parse body ────────────────────────────────────────────────
  let body: { url?: unknown };
  try {
    body = await req.json();
  } catch {
    return withSecurityHeaders(
      NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
    );
  }

  // ── Validate URL ──────────────────────────────────────────────
  const result = validateUrl(String(body.url ?? ''));
  if (!result.ok) {
    return withSecurityHeaders(
      NextResponse.json({ error: result.error }, { status: 422 })
    );
  }

  // DNS rebinding protection: ensure resolved addresses are public.
  const hostname = new URL(result.url).hostname;
  if (await resolvesToPrivateOrReservedIp(hostname)) {
    return withSecurityHeaders(
      NextResponse.json(
        { error: 'This URL resolves to a private or reserved network address.' },
        { status: 422 }
      )
    );
  }

  // ── Scan ──────────────────────────────────────────────────────
  try {
    const report = await scanPage(result.url);

    // Persist for shareable links
    saveReport(report);

    return withSecurityHeaders(NextResponse.json(report, { status: 200 }));
  } catch (err) {
    console.error('[scan] error:', err);
    // Never leak internal error details to the client
    return withSecurityHeaders(
      NextResponse.json(
        { error: 'Scan failed. The page may be unreachable or blocked headless browsers.' },
        { status: 500 }
      )
    );
  }
}
