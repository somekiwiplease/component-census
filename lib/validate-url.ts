/**
 * validate-url.ts
 * SSRF protection — blocks private IPs, cloud metadata endpoints,
 * credentials in URLs, suspicious ports, and non-HTTP(S) schemes.
 */

import dns from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import net from 'node:net';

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

// ─── Blocked IP ranges ────────────────────────────────────────────────────────

const BLOCKED_RANGES = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8],         // "This" network
  ['10.0.0.0', 8],        // RFC-1918
  ['100.64.0.0', 10],     // Shared address space (RFC-6598)
  ['127.0.0.0', 8],       // Loopback
  ['169.254.0.0', 16],    // Link-local, incl. cloud metadata
  ['172.16.0.0', 12],     // RFC-1918
  ['192.0.0.0', 24],      // IETF protocol assignments
  ['192.0.2.0', 24],      // TEST-NET-1
  ['192.88.99.0', 24],    // 6to4 relay anycast
  ['192.168.0.0', 16],    // RFC-1918
  ['198.18.0.0', 15],     // Benchmarking
  ['198.51.100.0', 24],   // TEST-NET-2
  ['203.0.113.0', 24],    // TEST-NET-3
  ['224.0.0.0', 4],       // Multicast
  ['240.0.0.0', 4],       // Reserved + broadcast
] as const) BLOCKED_RANGES.addSubnet(addr, prefix, 'ipv4');
for (const [addr, prefix] of [
  ['::', 128],            // Unspecified
  ['::1', 128],           // Loopback
  ['64:ff9b::', 96],      // NAT64 (can wrap private IPv4)
  ['64:ff9b:1::', 48],    // Local-use NAT64
  ['100::', 64],          // Discard-only
  ['2001:db8::', 32],     // Documentation
  ['2002::', 16],         // 6to4 (can wrap private IPv4)
  ['fc00::', 7],          // Unique local
  ['fe80::', 10],         // Link-local
  ['ff00::', 8],          // Multicast
] as const) BLOCKED_RANGES.addSubnet(addr, prefix, 'ipv6');

/** Ports a page may load from; anything else is treated as internal probing. */
export const ALLOWED_PORTS = new Set(['', '80', '443', '8080', '8443', '3000', '4000', '5000']);

// ─── Types ────────────────────────────────────────────────────────────────────

export type ValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

/** Unwrap IPv4-mapped IPv6 (::ffff:7f00:1 or ::ffff:127.0.0.1) to plain IPv4. */
function unmapIpv4(ip: string): string {
  const m = ip.match(/^::ffff:(.+)$/i);
  if (!m) return ip;
  if (net.isIPv4(m[1])) return m[1];
  const hex = m[1].match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (!hex) return ip;
  const a = parseInt(hex[1], 16);
  const b = parseInt(hex[2], 16);
  return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
}

/** True for any address that is not plainly public. Non-IP strings return false. */
export function isBlockedIpLiteral(ip: string): boolean {
  const addr = unmapIpv4(ip.trim().toLowerCase().replace(/^\[|\]$/g, ''));
  const family = net.isIP(addr);
  if (family === 4) return BLOCKED_RANGES.check(addr, 'ipv4');
  if (family === 6) return BLOCKED_RANGES.check(addr, 'ipv6');
  return false;
}

/** Resolve a hostname and return its addresses, or null if any of them is blocked. */
export async function resolvePublicAddresses(hostname: string): Promise<LookupAddress[] | null> {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    return isBlockedIpLiteral(host) ? null : [{ address: host, family: net.isIP(host) }];
  }
  if (BLOCKED_HOSTNAMES.has(host.toLowerCase())) return null;
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (records.length === 0) return null;
    return records.some((r) => isBlockedIpLiteral(r.address)) ? null : records;
  } catch {
    // If DNS fails, fail closed to avoid scanning unknown/internal targets.
    return null;
  }
}

export async function resolvesToPrivateOrReservedIp(hostname: string): Promise<boolean> {
  return (await resolvePublicAddresses(hostname)) === null;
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
