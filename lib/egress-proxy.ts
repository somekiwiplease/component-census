/**
 * egress-proxy.ts
 * A tiny local HTTP proxy that every headless-browser request goes through.
 *
 * Checking the URL a person types is not enough: the page it loads can
 * redirect, embed frames, fetch scripts or open WebSockets to anywhere,
 * including the server's own network. Routing all browser traffic through
 * this proxy means every hop is checked, and because the proxy connects to
 * the exact address it validated, DNS rebinding cannot swap in a private IP
 * between the check and the connection.
 */

import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { ALLOWED_PORTS, resolvePublicAddresses } from './validate-url';

const CONNECT_TIMEOUT_MS = 15_000;

export interface EgressProxy {
  /** Pass to chromium.launch({ proxy: { server } }). */
  server: string;
  close: () => Promise<void>;
}

/** Validate host and port, returning the address to connect to, or null if refused. */
async function pickAddress(hostname: string, port: number): Promise<string | null> {
  const defaultPort = port === 80 || port === 443;
  if (!defaultPort && !ALLOWED_PORTS.has(String(port))) return null;
  const records = await resolvePublicAddresses(hostname);
  return records?.[0]?.address ?? null;
}

function refuse(socket: net.Socket) {
  if (!socket.destroyed) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  }
}

/** Start a proxy on a random loopback port. Close it when the browser is done. */
export async function startEgressProxy(): Promise<EgressProxy> {
  const sockets = new Set<net.Socket>();
  const track = (s: net.Socket) => {
    sockets.add(s);
    s.once('close', () => sockets.delete(s));
  };

  const server = http.createServer(async (req, res) => {
    // Plain-HTTP requests arrive with an absolute URL.
    let target: URL;
    try {
      target = new URL(req.url ?? '');
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (target.protocol !== 'http:') {
      res.writeHead(403).end();
      return;
    }
    const port = Number(target.port || 80);
    const address = await pickAddress(target.hostname, port);
    if (!address) {
      res.writeHead(403).end();
      return;
    }
    const headers = { ...req.headers };
    delete headers['proxy-connection'];
    delete headers['proxy-authorization'];
    const upstream = http.request(
      {
        host: address,
        port,
        method: req.method,
        path: `${target.pathname}${target.search}`,
        headers: { ...headers, host: target.host },
        timeout: CONNECT_TIMEOUT_MS,
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      }
    );
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  });

  // HTTPS and WebSockets arrive as CONNECT tunnels; TLS stays end-to-end.
  server.on('connect', async (req, client: net.Socket, head: Buffer) => {
    track(client);
    client.on('error', () => client.destroy());
    const m = (req.url ?? '').match(/^\[?([^\]]+?)\]?:(\d+)$/);
    if (!m) return refuse(client);
    const port = Number(m[2]);
    const address = await pickAddress(m[1], port);
    if (!address) return refuse(client);

    const upstream = net.connect({ host: address, port, timeout: CONNECT_TIMEOUT_MS });
    track(upstream);
    upstream.once('connect', () => {
      upstream.setTimeout(0);
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on('timeout', () => upstream.destroy());
    upstream.on('error', () => refuse(client));
    upstream.on('close', () => client.destroy());
    client.on('close', () => upstream.destroy());
  });

  server.on('connection', track);

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address() as AddressInfo;

  return {
    server: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}

/**
 * Note: Playwright already adds <-loopback> to the proxy bypass list, so
 * localhost requests go through the proxy too (and get refused).
 *
 * Chromium flags shared by every headless launch.
 * The sandbox stays on unless CHROMIUM_NO_SANDBOX=true (some containers need it off;
 * prefer a non-root user with the default seccomp profile instead).
 */
export function chromiumArgs(): string[] {
  const args = [
    '--disable-dev-shm-usage',
    '--disable-gpu',
    // Keep WebRTC from revealing or reaching local addresses outside the proxy.
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  ];
  if (process.env.CHROMIUM_NO_SANDBOX === 'true') {
    args.push('--no-sandbox', '--disable-setuid-sandbox');
  }
  return args;
}
