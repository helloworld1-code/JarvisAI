import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import type { SocialProvider } from '@/components/auth/social-buttons';
import { apiJson } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { isDesktopApp } from '@/lib/desktop-signin';

/**
 * A link back into the app, for emails (confirm, reset password) and Google sign-in: the web page's own
 * address on the web, the app's link (jarvismobile://…, or exp://… in Expo Go) on phones.
 */
export function appLink(path: string) {
  if (Platform.OS === 'web') return typeof window === 'undefined' ? path : new URL(path, window.location.origin).toString();
  return Linking.createURL(path);
}

/** The Cloudflare Turnstile token goes in this header; no token (check switched off) sends nothing */
export function captchaHeaders(token: string | undefined): Record<string, string> | undefined {
  return token ? { 'x-captcha-response': token } : undefined;
}

type AuthError = { message?: string; status?: number; code?: string } | null | undefined;

/** Plain words for what went wrong with sign-in, sign-up or a reset */
export function authErrorMessage(error: AuthError, fallback: string) {
  if (!error) return fallback;
  if (error.status === 0 || error.status === undefined) return 'Jarvis could not reach its server. Check your connection and try again.';
  if (error.status === 429) return 'Too many tries. Wait a minute, then try again.';
  switch (error.code) {
    case 'EMAIL_NOT_VERIFIED':
      return 'Confirm your email first. We just sent you a new confirmation link.';
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'That email and password don’t match an account.';
    case 'INVALID_TOKEN':
      return 'This link has expired or was already used. Ask for a new one.';
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'An account with this email already exists. Sign in instead.';
    default:
      return error.message || fallback;
  }
}

/** Which sign-in options the server has switched on (Google, GitHub) */
export async function fetchSocialProviders(): Promise<SocialProvider[]> {
  try {
    const config = await apiJson<{ socialProviders?: unknown }>('/api/config');
    return Array.isArray(config.socialProviders)
      ? config.socialProviders.filter((item): item is SocialProvider => item === 'google' || item === 'github')
      : [];
  } catch {
    return [];
  }
}

const PROVIDER_NAME: Record<SocialProvider, string> = { google: 'Google', github: 'GitHub' };

/**
 * The buttons to show: Google always (it explains itself if the server has it off), GitHub only once the server says
 * it's switched on, so there's no button that can't work.
 */
export function visibleSocialProviders(available: SocialProvider[]): SocialProvider[] {
  return available.includes('github') ? ['google', 'github'] : ['google'];
}

// Agreeing on the create-account screen, then continuing with Google: the agreement is kept on this device
// for a few minutes so the app can record it on the new account when you come back, instead of asking again.
const PENDING_AGREEMENT_KEY = 'jarvis.pendingAgreement';
const PENDING_AGREEMENT_MS = 30 * 60 * 1000;

export async function rememberAgreement(version: number) {
  await AsyncStorage.setItem(PENDING_AGREEMENT_KEY, JSON.stringify({ version, at: Date.now() })).catch(() => undefined);
}

/** The agreement given on this device in the last half hour, if any (it's used up by reading it) */
export async function takeRememberedAgreement(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_AGREEMENT_KEY);
    await AsyncStorage.removeItem(PENDING_AGREEMENT_KEY);
    const saved = raw ? (JSON.parse(raw) as { version?: unknown; at?: unknown }) : null;
    if (typeof saved?.version !== 'number' || typeof saved.at !== 'number') return null;
    return Date.now() - saved.at < PENDING_AGREEMENT_MS ? saved.version : null;
  } catch {
    return null;
  }
}

/** Records on your account that you agreed to this Terms version (e.g. after your first Google sign-in) */
export async function recordAgreement(version: number) {
  await apiJson('/api/me/agreement', { method: 'POST', json: { version } });
}

/**
 * Continue with Google or GitHub. The web page goes to the provider and comes back signed in; phones open it in a
 * secure in-app browser and return to the app; the desktop apps send Google sign-in to your browser. Resolves with an error message, or null when it went ahead.
 */
export async function startSocialSignIn(provider: SocialProvider, available: SocialProvider[]): Promise<string | null> {
  if (!available.includes(provider)) return `${PROVIDER_NAME[provider]} sign-in isn’t switched on for Jarvis yet.`;
  // Google won't sign in inside the Mac and Windows apps' web view: finish in the browser instead
  if (provider === 'google' && isDesktopApp()) {
    router.push({ pathname: '/desktop-signin', params: { provider } });
    return null;
  }
  const { error } = await authClient.signIn.social({
    provider,
    callbackURL: appLink('/'),
    errorCallbackURL: appLink('/login?social=failed'),
  });
  return error ? authErrorMessage(error, `${PROVIDER_NAME[provider]} sign-in didn’t work. Please try again.`) : null;
}
