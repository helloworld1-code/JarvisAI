import type { Context, MiddlewareHandler } from 'hono';

import { auth } from '../auth.js';
import { withAppToken } from './app-token.js';

export type SignedIn = { Variables: { userId: string } };

/**
 * Lets a request through only with a valid session (the session cookie on the web and in the phone app, or a bearer
 * token from the desktop Jarvis Code window and the CLI), and records whose it is. Every data route reads the user id
 * from here, never from the request body or URL.
 */
export const requireSession: MiddlewareHandler<SignedIn> = async (c, next) => {
  const headers = await withAppToken(c.req.raw.headers);
  const session = await auth.api.getSession({ headers }).catch(() => null);
  if (!session?.user) return c.json({ error: 'Sign in to continue.' }, 401);
  // An app can say whose data a request is about. Someone else may have signed in there since, in another tab or while
  // the request waited: it must not touch theirs.
  const about = c.req.header('x-jarvis-user');
  if (about && about !== session.user.id) return c.json({ error: 'You’re signed in with another account now, so nothing was changed.' }, 409);
  c.set('userId', session.user.id);
  await next();
};

export function userId(c: Context<SignedIn>) {
  return c.get('userId');
}
