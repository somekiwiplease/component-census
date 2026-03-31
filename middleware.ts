/**
 * middleware.ts
 * Runs on every request. Adds hardened HTTP security headers.
 */

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const res = NextResponse.next();
  const isProd = process.env.NODE_ENV === 'production';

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

  // Content Security Policy.
  // Keep development permissive for Next.js tooling, tighten production.
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  res.headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob:",
      "font-src 'self' https://fonts.gstatic.com",
      "connect-src 'self'",
      "media-src 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join('; ')
  );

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
