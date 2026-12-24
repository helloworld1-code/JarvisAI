import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';

import { auth } from './auth.js';
import { env, isProduction } from './env.js';
import { fromTrustedProxy, withClientIp } from './lib/client-ip.js';
import { refuseUnlistedExpoCallback } from './lib/expo-callback-guard.js';
import { checkEmail } from './lib/mailer.js';
import { requireSession, type SignedIn } from './lib/session.js';
import { account } from './routes/account.js';
import { ai } from './routes/ai.js';
import { chats } from './routes/chats.js';
import { code } from './routes/code.js';
import { library } from './routes/library.js';
import { profile } from './routes/profile.js';
import { prisma } from './lib/prisma.js';
import { ensureBucket } from './lib/storage.js';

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

// In production everything goes through the JarvisAI web app (same address as the site, so sign-in cookies are
// first-party and work in Safari). Requests that skip it and come straight to this server are refused.
if (env.PROXY_SECRET) {
  app.use('/api/*', async (c, next) => {
    if (!fromTrustedProxy(c)) return c.json({ error: 'Not found.' }, 404);
    await next();
  });
}

// only the JarvisAI web app may call the API from a browser (phones don't send an Origin, so CORS doesn't apply)
app.use(
  '/api/*',
  cors({
    origin: (origin) => (env.APP_ORIGINS.includes(origin) ? origin : null),
    allowHeaders: ['Content-Type', 'Authorization', 'x-captcha-response', 'x-jarvis-user'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    maxAge: 600,
  }),
);

// requests bigger than a chat with photos are refused before they're read
app.use('/api/*', bodyLimit({ maxSize: 12 * 1024 * 1024, onError: (c) => c.json({ error: 'That request is too large.' }, 413) }));

app.on(['GET', 'POST'], '/api/auth/*', async (c) => {
  const refused = await refuseUnlistedExpoCallback(c);
  if (refused) return refused;
  return auth.handler(withClientIp(c));
});

// public: which sign-in options this server offers, and the current Terms version (nothing secret)
app.get('/api/config', (c) =>
  c.json({
    socialProviders: [
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? ['google'] : []),
      ...(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET ? ['github'] : []),
    ],
    agreementVersion: env.AGREEMENT_VERSION,
  }),
);

// everything else under /api needs a signed-in user, and only ever sees that user's own data
const data = new Hono<SignedIn>();
data.use('*', requireSession);
data.route('/', chats);
data.route('/', library);
data.route('/', profile);
data.route('/', ai);
data.route('/', code);
data.route('/', account);
app.route('/api', data);

// for Docker and the app's connection check: is the API up, and can it reach the database? The JarvisAI web app may
// read it from its own address (the strict same-origin rule above would otherwise make the app think it's offline).
app.use('/health', cors({ origin: (origin) => (env.APP_ORIGINS.includes(origin) ? origin : null) }));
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

checkEmail();

// photo storage is ready before anyone uploads; a failure is logged (photos fail) but sign-in and chat keep working
ensureBucket().catch((error: unknown) => {
  console.error('Photo storage is not reachable:', error instanceof Error ? error.message : error);
});
