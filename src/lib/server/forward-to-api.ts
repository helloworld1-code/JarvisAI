/**
 * Runs on EAS Hosting (server code only, never in the app bundle). The website forwards /api/* and /health to
 * JarvisAI's server on Render, so the browser only ever talks to the site's own address: sign-in cookies stay
 * first-party (Safari blocks cookies set by another site), and the server's address and secret stay private.
 *
 * Settings (EAS environment variables, "sensitive" visibility, environment "production"):
 *   JARVIS_API_ORIGIN    the Render server, e.g. https://jarvisai-api.onrender.com
 *   JARVIS_PROXY_SECRET  the same value as PROXY_SECRET on the server
 */

import { WAKING_ANSWER } from '@/lib/waking';

// what the browser may send on to the server; everything else (other cookies' hosts, hop-by-hop headers) is dropped
const FORWARD_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'authorization',
  'content-type',
  'cookie',
  'origin',
  'user-agent',
  'x-captcha-response',
  'x-jarvis-user',
  'expo-origin',
  'x-skip-oauth-proxy',
];

// Render's own answers while it starts the server: plain text or a page. The server itself always answers in JSON.
const NOT_READY = [429, 502, 503, 504];

// headers the platform recomputes, or that would be wrong after the body is re-streamed
const DROP_RESPONSE_HEADERS = ['content-encoding', 'content-length', 'transfer-encoding', 'connection'];

function clientAddress(request: Request): string {
  return (
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

export async function forwardToApi(request: Request): Promise<Response> {
  const origin = process.env.JARVIS_API_ORIGIN?.replace(/\/+$/, '');
  const secret = process.env.JARVIS_PROXY_SECRET;
  if (!origin || !secret) return Response.json({ error: 'Jarvis’s server isn’t set up yet.' }, { status: 503 });

  const incoming = new URL(request.url);
  const target = `${origin}${incoming.pathname}${incoming.search}`;

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  headers.set('x-jarvis-proxy-secret', secret);
  headers.set('x-jarvis-proxy-client-ip', clientAddress(request));

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      // sign-in redirects (to Google, GitHub, back to the app) go to the browser as they are
      redirect: 'manual',
    });
  } catch {
    // the server may have handled it before the connection broke: only what is safe to repeat is sent again by the app
    const repeatable = ['GET', 'HEAD', 'PUT', 'DELETE'].includes(request.method);
    return Response.json(repeatable ? WAKING_ANSWER : { error: WAKING_ANSWER.error }, { status: 503 });
  }
  if (NOT_READY.includes(upstream.status) && !upstream.headers.get('content-type')?.includes('json')) {
    await upstream.body?.cancel();
    return Response.json(WAKING_ANSWER, { status: 503 });
  }

  const responseHeaders = new Headers(upstream.headers);
  for (const name of DROP_RESPONSE_HEADERS) responseHeaders.delete(name);
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
}
