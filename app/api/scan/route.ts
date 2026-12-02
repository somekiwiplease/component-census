/**
 * POST /api/scan
 * Validates the URL, rate-limits by IP, runs the Playwright scanner,
 * persists the report, and returns the full ReportData as JSON.
 */

import { NextRequest, NextResponse } from 'next/server';
import { validateUrl, resolvesToPrivateOrReservedIp } from '@/lib/validate-url';
import { scanPage }           from '@/lib/scanner';
import { saveReport }         from '@/lib/db';
import { scanLimiter, claimBrowserSlot, clientKey } from '@/lib/rate-limit';

// Tell Next.js this route may take a while (Vercel: max function duration)
export const maxDuration = 60; // seconds

// ─── Helpers ─────────────────────────────────────────────────────────────────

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
  const key = clientKey(req);

  // ── Rate limiting ─────────────────────────────────────────────
  if (scanLimiter.isLimited(key)) {
    const retry = scanLimiter.retryAfter(key);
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
  // Read as text and re-check size: chunked requests carry no content-length.
  let body: { url?: unknown };
  try {
    const raw = await req.text();
    if (raw.length > 4_096) {
      return withSecurityHeaders(
        NextResponse.json({ error: 'Request body is too large.' }, { status: 413 })
      );
    }
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object') throw new Error('not an object');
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
  const release = claimBrowserSlot();
  if (!release) {
    return withSecurityHeaders(
      NextResponse.json(
        { error: 'The scanner is busy right now. Please try again in a moment.' },
        { status: 503, headers: { 'Retry-After': '15' } }
      )
    );
  }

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
  } finally {
    release();
  }
}
