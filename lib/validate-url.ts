/**
 * validate-url.ts
 * SSRF protection — blocks private IPs, cloud metadata endpoints,
 * credentials in URLs, suspicious ports, and non-HTTP(S) schemes.
 */

import dns from 'node:dns/promises';

// ─── Blocked hostnames ────────────────────────────────────────────────────────

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::]',
  '[::1]',
  // Cloud metadata endpoints
  'metadata.google.internal',       // GCP
  'metadata.internal',
  'metadata',
  '169.254.169.254',                // AWS / GCP / Azure / DO
  '100.100.100.200',                // Alibaba Cloud
  'fd00:ec2::254',                  // AWS IPv6 metadata
]);

// ─── Blocked IP patterns ──────────────────────────────────────────────────────

const BLOCKED_IP_PATTERNS = [
  // IPv4 private / reserved ranges
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,                    // RFC-1918 Class A
  /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/,        // RFC-1918 Class B
  /^192\.168\.\d{1,3}\.\d{1,3}$/,                        // RFC-1918 Class C
  /^169\.254\.\d{1,3}\.\d{1,3}$/,                        // Link-local (incl. metadata)
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/, // Shared address (RFC-6598)
  /^192\.0\.2\.\d{1,3}$/,                                // TEST-NET-1 (RFC-5737)
  /^198\.51\.100\.\d{1,3}$/,                             // TEST-NET-2 (RFC-5737)
  /^203\.0\.113\.\d{1,3}$/,                              // TEST-NET-3 (RFC-5737)
  /^198\.(18|19)\.\d{1,3}\.\d{1,3}$/,                   // Benchmarking (RFC-2544)
  /^240\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,                   // Reserved
  /^255\.255\.255\.255$/,                                 // Broadcast
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,                   // Loopback full range
  /^0\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,                     // "This" network
  // IPv6 private / reserved
  /^fc[0-9a-f]{2}:/i,                                    // ULA
  /^fd[0-9a-f]{2}:/i,                                    // ULA
  /^fe80:/i,                                             // Link-local
  /^::1$/,                                               // Loopback
  /^::/,                                                 // Unspecified / loopback shorthand
];

// Allowed ports for public web URLs (anything else is suspicious)
const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443', '3000', '4000', '5000']);

// ─── Types ────────────────────────────────────────────────────────────────────

export type ValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

function normalizeIpLiteral(ip: string): string {
  const normalized = ip.trim().toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    return normalized.slice('::ffff:'.length);
  }
  return normalized;
}

export function isBlockedIpLiteral(ip: string): boolean {
  return BLOCKED_IP_PATTERNS.some((re) => re.test(normalizeIpLiteral(ip)));
}

export async function resolvesToPrivateOrReservedIp(hostname: string): Promise<boolean> {
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (records.length === 0) return true;
    return records.some((record) => isBlockedIpLiteral(record.address));
  } catch {
    // If DNS fails, fail closed to avoid scanning unknown/internal targets.
    return true;
  }
}

// ─── Validator ────────────────────────────────────────────────────────────────

export function validateUrl(input: string): ValidationResult {
  if (!input || typeof input !== 'string') {
    return { ok: false, error: 'No URL provided.' };
  }

  // Length guard — prevent ReDoS and gigantic inputs
  if (input.length > 2_048) {
    return { ok: false, error: 'URL is too long (max 2048 characters).' };
  }

  const trimmed = input.trim();

  // Add https:// if no scheme given
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  // Parse
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: "That doesn't look like a valid URL." };
  }

  // Only allow HTTP / HTTPS — block file://, ftp://, gopher://, etc.
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: 'Only HTTP and HTTPS URLs are supported.' };
  }

  // Block credentials embedded in URL (user:pass@host)
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs with embedded credentials are not supported.' };
  }

  // Port check — block uncommon / internal ports
  const port = parsed.port;
  if (port && !ALLOWED_PORTS.has(port)) {
    return { ok: false, error: `Port ${port} is not permitted. Use a standard web port.` };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ''); // strip [] from IPv6

  // Block explicitly named dangerous hostnames
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    return { ok: false, error: 'Private and internal addresses cannot be scanned.' };
  }

  // Block private / reserved IP ranges
  if (isBlockedIpLiteral(hostname)) {
    return { ok: false, error: 'Private and reserved IP ranges cannot be scanned.' };
  }

  // Must have at least one dot (rules out bare hostnames like "internal-server")
  if (!hostname.includes('.')) {
    return {
      ok: false,
      error: 'Please provide a full URL including a domain name (e.g. stripe.com).',
    };
  }

  // Block dotless TLD after the last dot (catches .local, .internal, .corp, .home)
  const tld = hostname.split('.').pop() ?? '';
  const INTERNAL_TLDS = new Set(['local', 'internal', 'corp', 'home', 'lan', 'intranet', 'private', 'test', 'example', 'invalid', 'localhost']);
  if (INTERNAL_TLDS.has(tld)) {
    return { ok: false, error: 'Internal network domains cannot be scanned.' };
  }

  return { ok: true, url: parsed.toString() };
}
