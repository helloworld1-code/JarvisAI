import type { Context, MiddlewareHandler } from 'hono';

import { auth } from '../auth.js';

export type SignedIn = { Variables: { userId: string } };

/**
 * Lets a request through only with a valid session (cookie on the web, bearer token from the phone app), and records
 * whose it is. Every data route reads the user id from here, never from the request body or URL.
 */
export const requireSession: MiddlewareHandler<SignedIn> = async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
  if (!session?.user) return c.json({ error: 'Sign in to continue.' }, 401);
  c.set('userId', session.user.id);
  await next();
};

export function userId(c: Context<SignedIn>) {
  return c.get('userId');
}
