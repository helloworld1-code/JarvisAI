import { auth } from '../auth.js';

// a signed session cookie value: the session token, a dot, and its signature (the signature may be URL-encoded)
const SIGNED_TOKEN = /^[A-Za-z0-9_-]{16,128}\.[A-Za-z0-9_%+/=-]{16,128}$/;

/**
 * Apps that can't keep the website's cookies (the desktop app's Jarvis Code window and the Jarvis CLI) send their
 * session as `Authorization: Bearer <token>`, the token they got from the desktop sign-in (lib/desktop-signin.ts).
 * This puts it back where the session check looks for it, as the session cookie. Better Auth then checks the
 * signature and the session exactly as for the website, so a made-up or tampered token is simply not signed in.
 * Requests that already carry cookies (the website) are left as they are.
 */
export async function withAppToken(original: Headers): Promise<Headers> {
  const authorization = original.get('authorization');
  if (!authorization || original.get('cookie')) return original;
  if (authorization.slice(0, 7).toLowerCase() !== 'bearer ') return original;
  const token = authorization.slice(7).trim();
  if (!SIGNED_TOKEN.test(token)) return original;
  const { authCookies } = await auth.$context;
  const headers = new Headers(original);
  headers.set('cookie', `${authCookies.sessionToken.name}=${token}`);
  return headers;
}
