/**
 * middleware.ts
 * Runs on every request. Adds hardened HTTP security headers.
 */

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const isProd = process.env.NODE_ENV === 'production';

  // Content Security Policy.
  // Production: scripts must carry this request's nonce (Next.js adds it to its own
  // scripts when it sees the nonce in the request's CSP header), so injected inline
  // script cannot run. Development stays permissive for hot reload tooling.
  const nonce = btoa(crypto.randomUUID());
  const scriptSrc = isProd
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  const csp = [
    "default-src 'self'",
    scriptSrc,
    // Inline styles are needed for React style props (swatches, gradients, sizes).
    "style-src 'self' 'unsafe-inline'",
    // No remote images: scanned values like url(...) in a gradient cannot call out.
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProd ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('content-security-policy', csp);
  requestHeaders.set('x-nonce', nonce);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set('Content-Security-Policy', csp);

  // ── Security headers ─────────────────────────────────────────────────────
  // Prevent MIME-type sniffing
  res.headers.set('X-Content-Type-Options', 'nosniff');

  // Prevent clickjacking
  res.headers.set('X-Frame-Options', 'DENY');

  // Minimal referrer info sent cross-origin
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Restrict browser features we don't use
  res.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=()'
  );
  res.headers.set('Cross-Origin-Opener-Policy', 'same-origin');

  // HTTPS enforcement (strict transport security — only meaningful in production)
  if (req.nextUrl.protocol === 'https:') {
    res.headers.set(
      'Strict-Transport-Security',
      'max-age=63072000; includeSubDomains; preload' // 2 years
    );
  }

  // Remove server fingerprint
  res.headers.delete('X-Powered-By');
  res.headers.delete('Server');

  return res;
}

export const config = {
  // Apply to all routes except Next.js internals and static files
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
