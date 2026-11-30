import type { Context } from 'hono';

import { env } from '../env.js';

const CALLBACK_FIELDS = ['callbackURL', 'redirectTo', 'errorCallbackURL', 'newUserCallbackURL'] as const;

/** Whether an exp:// address is one of the Expo Go addresses listed in EXPO_GO_ORIGINS (that address or below it) */
function allowedExpoUrl(value: string) {
  return env.EXPO_GO_ORIGINS.some((origin) => value === origin || value.startsWith(`${origin}/`));
}

/**
 * Better Auth's Expo plugin trusts every exp:// address while the server runs in development, and sign-in sends the
 * session (or a reset code) back to that address. Someone on the same network could then receive another person's
 * sign-in. This refuses any exp:// return address that isn't listed in EXPO_GO_ORIGINS, before Better Auth sees it.
 * Returns a refusal, or null when the request may go ahead.
 */
export async function refuseUnlistedExpoCallback(c: Context): Promise<Response | null> {
  const values: string[] = [];
  for (const field of CALLBACK_FIELDS) {
    const fromQuery = c.req.query(field);
    if (fromQuery) values.push(fromQuery);
  }
  if (c.req.method === 'POST' && c.req.header('content-type')?.includes('application/json')) {
    // a copy, so Better Auth still reads the original body
    const body = (await c.req.raw.clone().json().catch(() => null)) as Record<string, unknown> | null;
    for (const field of CALLBACK_FIELDS) {
      const value = body?.[field];
      if (typeof value === 'string') values.push(value);
    }
  }
  const unlisted = values.find((value) => value.trim().toLowerCase().startsWith('exp:') && !allowedExpoUrl(value.trim()));
  return unlisted ? c.json({ error: 'That return address isn’t allowed.' }, 403) : null;
}
