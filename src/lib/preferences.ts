import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { Workspace } from '@/lib/chat-history';

/**
 * Settings that change how Jarvis behaves, kept on this device for each account: the side the app opens on, how
 * Enter sends, and what Jarvis should know about you and how to answer (sent with every chat as instructions).
 */
export type ResponseStyle = 'concise' | 'balanced' | 'detailed';
export type SendWith = 'enter' | 'modEnter';

export type Preferences = {
  /** the side a new visit opens on */
  defaultWorkspace: Workspace;
  /** on a keyboard: Enter sends (Shift+Enter for a new line), or Cmd/Ctrl+Enter sends */
  sendWith: SendWith;
  /** what Jarvis should know about you, in every chat */
  aboutYou: string;
  responseStyle: ResponseStyle;
  /** '' = the language you write in */
  replyLanguage: string;
};

export const ABOUT_YOU_MAX = 1500;
export const REPLY_LANGUAGES = ['English', 'Filipino', 'Cebuano', 'Spanish', 'French', 'German', 'Japanese', 'Korean', 'Chinese'];

const DEFAULTS: Preferences = { defaultWorkspace: 'chat', sendWith: 'enter', aboutYou: '', responseStyle: 'balanced', replyLanguage: '' };

let userId: string | null = null;
let current: Preferences = DEFAULTS;
/** true once this account's saved settings have been read (or found missing) on this device */
let loaded = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const keyFor = (id: string) => `jarvis.preferences.v1.${id}`;

function clean(value: unknown): Preferences {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Preferences>;
  return {
    defaultWorkspace: v.defaultWorkspace === 'code' ? 'code' : 'chat',
    sendWith: v.sendWith === 'modEnter' ? 'modEnter' : 'enter',
    aboutYou: typeof v.aboutYou === 'string' ? v.aboutYou.slice(0, ABOUT_YOU_MAX) : '',
    responseStyle: v.responseStyle === 'concise' || v.responseStyle === 'detailed' ? v.responseStyle : 'balanced',
    replyLanguage: typeof v.replyLanguage === 'string' && REPLY_LANGUAGES.includes(v.replyLanguage) ? v.replyLanguage : '',
  };
}

/** Loads the signed-in account's settings (null when signed out: back to the defaults). Called from the root layout. */
export function setPreferencesUser(id: string | null) {
  if (id === userId) return;
  userId = id;
  current = DEFAULTS;
  loaded = false;
  notify();
  if (!id) return;
  void AsyncStorage.getItem(keyFor(id))
    .then((raw) => {
      if (userId !== id) return;
      if (raw) current = clean(JSON.parse(raw));
    })
    .catch(() => undefined)
    .finally(() => {
      if (userId !== id) return;
      loaded = true;
      notify();
    });
}

export function getPreferences() {
  return current;
}

export function setPreference<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  current = clean({ ...current, [key]: value });
  notify();
  if (userId) void AsyncStorage.setItem(keyFor(userId), JSON.stringify(current)).catch(() => undefined);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePreferences() {
  return useSyncExternalStore(subscribe, getPreferences, () => DEFAULTS);
}

/** True once the signed-in account's settings are known on this device */
export function usePreferencesLoaded() {
  return useSyncExternalStore(subscribe, () => loaded, () => false);
}

const STYLE_TEXT: Record<ResponseStyle, string | null> = {
  concise: 'Keep replies short and to the point: the answer first, with no more detail than needed.',
  balanced: null,
  detailed: 'Give thorough replies: explain the reasoning, cover the important details and give examples where they help.',
};

/** The settings part of the instructions sent with a chat message (undefined when nothing is set) */
export function personalInstructions(prefs: Preferences = current): string | undefined {
  const parts = [
    prefs.aboutYou.trim() ? `About the user, in their own words:\n${prefs.aboutYou.trim()}` : null,
    STYLE_TEXT[prefs.responseStyle],
    prefs.replyLanguage ? `Reply in ${prefs.replyLanguage} unless the user asks for another language.` : null,
  ].filter(Boolean);
  return parts.length ? parts.join('\n\n') : undefined;
}
