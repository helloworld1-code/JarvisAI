import { Platform } from 'react-native';

import type { SocialProvider } from '@/components/auth/social-buttons';

/**
 * Signing in to the Mac and Windows apps through your normal browser (Google refuses to sign in inside an app's web
 * view). The desktop app keeps a random secret (the verifier) and gives the browser only its hash (the challenge);
 * the server explains the rest (server/src/lib/desktop-signin.ts).
 */

/** True inside the JarvisAI Mac or Windows app, which marks its window when it opens the site */
export function isDesktopApp() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && (window as { __JARVIS_DESKTOP__?: unknown }).__JARVIS_DESKTOP__ === true;
}

/** True inside a desktop app new enough to open the Jarvis Code window (10.1 and later), which marks its window */
export function canOpenCodeWindow() {
  return isDesktopApp() && (window as { __JARVIS_DESKTOP_CODE__?: unknown }).__JARVIS_DESKTOP_CODE__ === true;
}

/** Opens the Jarvis Code window: the desktop app catches this address and opens its own window instead of a page */
export function openCodeWindow() {
  window.location.assign('/desktop-code');
}

/** The browser page that finishes the sign-in. The desktop app opens this one address in your browser. */
export const CONNECT_PATH = '/connect-desktop';

export const DESKTOP_KEY = /^[A-Za-z0-9_-]{43}$/;

function base64url(bytes: Uint8Array) {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** A new verifier (kept by the app) and its challenge (sent to the browser) */
export async function newDesktopSignIn() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

/** The code both screens show, so you can tell you're connecting your own app: 8 digits from the challenge */
export function pairingCode(challenge: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let value = 0;
  for (const char of challenge.slice(0, 8)) value = (value * 64 + Math.max(0, alphabet.indexOf(char))) % 100_000_000;
  const digits = String(value).padStart(8, '0');
  return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

/** The browser address for a challenge */
export function connectUrl(challenge: string, provider: SocialProvider) {
  const url = new URL(CONNECT_PATH, window.location.origin);
  url.searchParams.set('challenge', challenge);
  url.searchParams.set('provider', provider);
  return url.toString();
}
