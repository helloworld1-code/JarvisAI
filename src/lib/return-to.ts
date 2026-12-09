import { Platform } from 'react-native';

/**
 * Coming back to the page that sent you to sign in (web only). Used by the page that connects the Jarvis CLI: you
 * sign in with email and land back on it, wherever the app was about to go. Only that page can be remembered, so this
 * can't send anyone elsewhere, and only for 15 minutes in this tab.
 */
const KEY = 'jarvis.returnTo';
const ALLOWED = /^\/connect-desktop\?[A-Za-z0-9_=&%.-]*$/;
const KEEP_MS = 15 * 60 * 1000;

const storage = () => (Platform.OS === 'web' && typeof sessionStorage !== 'undefined' ? sessionStorage : null);

export function rememberReturnTo(path: string) {
  if (ALLOWED.test(path)) storage()?.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
}

/** The remembered page, if any (it stays remembered until clearReturnTo, or for 15 minutes) */
export function peekReturnTo(): string | null {
  const raw = storage()?.getItem(KEY);
  if (!raw) return null;
  try {
    const { path, at } = JSON.parse(raw) as { path?: unknown; at?: unknown };
    if (typeof path === 'string' && ALLOWED.test(path) && typeof at === 'number' && Date.now() - at < KEEP_MS) return path;
  } catch {
    // not ours
  }
  storage()?.removeItem(KEY);
  return null;
}

export function clearReturnTo() {
  storage()?.removeItem(KEY);
}
