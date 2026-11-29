import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';

import { auth } from './auth.js';
import { env, isProduction } from './env.js';
import { prisma } from './lib/prisma.js';

const app = new Hono();

// headers from the security report: no framing, no content sniffing, no referrer leaks, and the API serves no pages
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    xFrameOptions: 'DENY',
    referrerPolicy: 'no-referrer',
    strictTransportSecurity: isProduction ? 'max-age=31536000; includeSubDomains' : false,
  }),
);

// only the JarvisAI web app may call the API from a browser (phones don't send an Origin, so CORS doesn't apply)
app.use(
  '/api/*',
  cors({
    origin: (origin) => (env.APP_ORIGINS.includes(origin) ? origin : null),
    allowHeaders: ['Content-Type', 'Authorization', 'x-captcha-response'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    maxAge: 600,
  }),
);

// requests bigger than a chat with photos are refused before they're read
app.use('/api/*', bodyLimit({ maxSize: 12 * 1024 * 1024, onError: (c) => c.json({ error: 'That request is too large.' }, 413) }));

app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

// for Docker and the app's connection check: is the API up, and can it reach the database?
app.get('/health', async (c) => {
  try {
    await prisma.$queryRaw`select 1`;
    return c.json({ ok: true });
  } catch {
    return c.json({ ok: false }, 503);
  }
});

app.notFound((c) => c.json({ error: 'Not found.' }, 404));
app.onError((error, c) => {
  console.error(error);
  return c.json({ error: 'Something went wrong on the server.' }, 500);
});

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`JarvisAI API listening on http://localhost:${info.port}`);
});
