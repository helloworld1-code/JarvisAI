import { timingSafeEqual } from 'node:crypto';

import { getConnInfo } from '@hono/node-server/conninfo';
import type { Context } from 'hono';

import { env } from '../env.js';

/**
 * The header Better Auth reads the caller's address from (for rate limits and session records). The API always sets
 * it itself, so a caller can't choose their own address: a forged X-Forwarded-For would otherwise give every guess a
 * fresh rate-limit allowance.
 */
export const CLIENT_IP_HEADER = 'x-jarvis-client-ip';

/** Headers the JarvisAI web app adds when it forwards a request here (see src/app/api/[...path]+api.ts in the app) */
export const PROXY_SECRET_HEADER = 'x-jarvis-proxy-secret';
export const PROXY_CLIENT_IP_HEADER = 'x-jarvis-proxy-client-ip';

/** Whether the request was forwarded by the JarvisAI web app (it carries the shared PROXY_SECRET) */
export function fromTrustedProxy(c: Context): boolean {
  const sent = c.req.header(PROXY_SECRET_HEADER);
  if (!env.PROXY_SECRET || !sent) return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(env.PROXY_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The caller's address. Forwarded by the JarvisAI web app: the address it saw. Behind a hosting platform's proxy, set TRUSTED_CLIENT_IP_HEADER to the header that platform
 * sets and overwrites itself (e.g. cf-connecting-ip on Cloudflare, fly-client-ip on Fly.io); otherwise the address of
 * the network connection is used.
 */
export function clientIp(c: Context): string {
  if (fromTrustedProxy(c)) {
    const forwarded = c.req.header(PROXY_CLIENT_IP_HEADER)?.trim();
    if (forwarded) return forwarded;
  }
  if (env.TRUSTED_CLIENT_IP_HEADER) {
    const fromProxy = c.req.header(env.TRUSTED_CLIENT_IP_HEADER)?.split(',')[0]?.trim();
    if (fromProxy) return fromProxy;
  }
  return getConnInfo(c).remote.address ?? 'unknown';
}

/** A copy of the request whose address header holds the real caller address, whatever the caller sent */
export function withClientIp(c: Context): Request {
  const headers = new Headers(c.req.raw.headers);
  headers.set(CLIENT_IP_HEADER, clientIp(c));
  // the shared secret goes no further than this check
  headers.delete(PROXY_SECRET_HEADER);
  headers.delete(PROXY_CLIENT_IP_HEADER);
  return new Request(c.req.raw, { headers });
}
