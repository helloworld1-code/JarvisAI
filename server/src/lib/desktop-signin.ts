import { createHash } from 'node:crypto';

import type { BetterAuthPlugin } from 'better-auth';
import { createAuthEndpoint, sessionMiddleware } from 'better-auth/api';
import { parseSetCookieHeader, setSessionCookie } from 'better-auth/cookies';
import * as z from 'zod';

/**
 * Signing in to the Mac and Windows apps through your normal browser. Google refuses to show its sign-in page inside
 * an app's built-in web view, so the desktop app sends you to the browser instead:
 *
 * 1. The app makes a random secret (the verifier) that never leaves it, and opens the browser at
 *    /connect-desktop with only its SHA-256 hash (the challenge).
 * 2. You sign in there and press Connect. That calls /desktop-signin/approve, which records "this challenge belongs to
 *    this account" for a few minutes.
 * 3. Meanwhile the app keeps calling /desktop-signin/poll with the verifier. Once the hash matches an approved
 *    challenge, the record is used up and the app gets a new session of its own.
 *
 * Someone who sees the browser address learns only the hash, which can't be turned back into the verifier, so they
 * can't collect the session. Both screens show the same short code so you can tell it's your own app you're connecting.
 *
 * The desktop app's Jarvis Code window and the Jarvis CLI can't use the website's cookies, so they ask for the session
 * as a token instead (`token: true`). Only the holder of the verifier can collect it, exactly as above; requests then
 * carry it as `Authorization: Bearer <token>` (see lib/app-token.ts).
 */

const APPROVAL_MINUTES = 5;
// 32 random bytes in base64url (the verifier), or their SHA-256 hash in base64url (the challenge): both 43 characters
const KEY = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const identifier = (challenge: string) => `desktop-signin:${challenge}`;
const hashOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export const desktopSignIn = () =>
  ({
    id: 'desktop-signin',
    endpoints: {
      approveDesktopSignIn: createAuthEndpoint(
        '/desktop-signin/approve',
        { method: 'POST', body: z.object({ challenge: KEY }), use: [sessionMiddleware] },
        async (ctx) => {
          const { challenge } = ctx.body;
          // a challenge can be approved once; pressing Connect again (or someone else racing you) changes nothing
          if (await ctx.context.internalAdapter.findVerificationValue(identifier(challenge))) {
            throw ctx.error('BAD_REQUEST', { message: 'This sign-in was already approved. Go back to the JarvisAI app.' });
          }
          await ctx.context.internalAdapter.createVerificationValue({
            identifier: identifier(challenge),
            value: ctx.context.session.user.id,
            expiresAt: new Date(Date.now() + APPROVAL_MINUTES * 60 * 1000),
          });
          return ctx.json({ approved: true });
        },
      ),
      pollDesktopSignIn: createAuthEndpoint(
        '/desktop-signin/poll',
        { method: 'POST', body: z.object({ verifier: KEY, token: z.boolean().optional() }) },
        async (ctx) => {
          // used up by reading it, so one approval signs in one app once
          const approval = await ctx.context.internalAdapter.consumeVerificationValue(identifier(hashOf(ctx.body.verifier)));
          if (!approval || approval.expiresAt < new Date()) return ctx.json({ status: 'pending' as const });
          const user = await ctx.context.internalAdapter.findUserById(approval.value);
          if (!user) return ctx.json({ status: 'pending' as const });
          const session = await ctx.context.internalAdapter.createSession(user.id);
          await setSessionCookie(ctx, { session, user });
          if (!ctx.body.token) return ctx.json({ status: 'done' as const });
          // the same signed value the session cookie carries, for apps that send it as a bearer token
          const cookie = parseSetCookieHeader(ctx.responseHeaders?.get('set-cookie') ?? '').get(ctx.context.authCookies.sessionToken.name);
          if (!cookie?.value) throw ctx.error('INTERNAL_SERVER_ERROR', { message: 'The sign-in could not be finished. Try again.' });
          return ctx.json({ status: 'done' as const, token: cookie.value });
        },
      ),
    },
    rateLimit: [
      // the app asks every few seconds while you're in the browser
      { pathMatcher: (path) => path === '/desktop-signin/poll', window: 60, max: 40 },
      { pathMatcher: (path) => path === '/desktop-signin/approve', window: 60, max: 5 },
    ],
  }) satisfies BetterAuthPlugin;
