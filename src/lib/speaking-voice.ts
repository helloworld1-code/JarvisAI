import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';

/**
 * How Jarvis sounds when it talks back in voice mode: an accent, one of this device's voices in that accent, and a
 * tone. Voices differ between phones, so the choice is kept on this device.
 */

export type ToneId = 'calm' | 'balanced' | 'bright' | 'deep';
export const TONES: { id: ToneId; label: string; detail: string; rate: number; pitch: number }[] = [
  { id: 'calm', label: 'Calm', detail: 'Slower and softer', rate: 0.9, pitch: 0.95 },
  { id: 'balanced', label: 'Balanced', detail: 'Natural pace', rate: 1, pitch: 1 },
  { id: 'bright', label: 'Bright', detail: 'Upbeat and quicker', rate: 1.07, pitch: 1.12 },
  { id: 'deep', label: 'Deep', detail: 'Lower and steady', rate: 0.95, pitch: 0.82 },
];

export type SpeakingVoice = { accent: string | null; voiceId: string | null; tone: ToneId };
export type VoiceOption = { id: string; label: string; detail: string; accent: string };

const STORAGE_KEY = '@jarvis/speaking-voice';
const DEFAULT: SpeakingVoice = { accent: null, voiceId: null, tone: 'balanced' };
export const PREVIEW_LINE = 'Hi, I’m Jarvis. This is how I’ll sound when we talk.';

const ACCENT_NAMES: Record<string, string> = {
  US: 'American',
  GB: 'British',
  AU: 'Australian',
  IN: 'Indian',
  IE: 'Irish',
  ZA: 'South African',
  NZ: 'New Zealand',
  CA: 'Canadian',
  SG: 'Singaporean',
  PH: 'Filipino',
  NG: 'Nigerian',
  SC: 'Scottish',
};

/** "en-us" / "en_US" → "en-US" */
function normalizeLanguage(language: string) {
  const [lang, region] = language.replace('_', '-').split('-');
  return region ? `${lang.toLowerCase()}-${region.toUpperCase()}` : lang.toLowerCase();
}

export function accentName(accent: string | null) {
  if (!accent) return 'Phone default';
  const region = accent.split('-')[1];
  return (region && ACCENT_NAMES[region]) || accent;
}

// --- the saved choice, shared by voice mode and Settings ---------------------------------------------------------

let current: SpeakingVoice = DEFAULT;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (!stored) return;
        const parsed = JSON.parse(stored) as Partial<SpeakingVoice>;
        current = {
          accent: typeof parsed.accent === 'string' ? parsed.accent : null,
          voiceId: typeof parsed.voiceId === 'string' ? parsed.voiceId : null,
          tone: TONES.some((tone) => tone.id === parsed.tone) ? (parsed.tone as ToneId) : 'balanced',
        };
        emit();
      })
      .catch(() => undefined);
  }
  return () => listeners.delete(listener);
}

export function getSpeakingVoice() {
  return current;
}

export function setSpeakingVoice(next: SpeakingVoice) {
  current = next;
  emit();
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
}

export function useSpeakingVoice() {
  return useSyncExternalStore(subscribe, getSpeakingVoice, () => DEFAULT);
}

// --- the voices on this device -----------------------------------------------------------------------------------

/** English voices on this device, best first, without iPhone's novelty voices (Bells, Zarvox…) */
export async function listVoices(): Promise<VoiceOption[]> {
  let voices: Speech.Voice[] = [];
  try {
    voices = await Speech.getAvailableVoicesAsync();
  } catch {
    return [];
  }
  let english = voices.filter((voice) => normalizeLanguage(voice.language).startsWith('en'));
  if (Platform.OS === 'ios') {
    english = english.filter(
      (voice) => !voice.identifier.includes('speech.synthesis.voice') && !voice.identifier.includes('eloquence'),
    );
  }
  if (Platform.OS === 'android') {
    // Google's engine names its real voices like "en-us-x-iob-local"; the rest are duplicates of the language default
    const named = english.filter((voice) => voice.name.includes('-x-'));
    if (named.length > 0) english = named;
  }

  const seen = new Set<string>();
  const counters = new Map<string, number>();
  const options: (VoiceOption & { rank: number })[] = [];
  for (const voice of english) {
    if (seen.has(voice.identifier)) continue;
    seen.add(voice.identifier);
    const accent = normalizeLanguage(voice.language);
    const premium = voice.identifier.includes('premium');
    const enhanced = premium || voice.quality === Speech.VoiceQuality.Enhanced;
    let label = voice.name;
    let detail = premium ? 'Premium' : enhanced ? 'Enhanced' : 'Standard';
    if (Platform.OS === 'android') {
      const count = (counters.get(accent) ?? 0) + 1;
      counters.set(accent, count);
      label = `Voice ${count}`;
      detail = voice.name.endsWith('-network') ? 'Online · clearer' : 'Works offline';
    } else if (Platform.OS === 'web') {
      label = voice.name.replace(/^(Google|Microsoft)\s+/, '').replace(/\s*\(.*\)$/, '');
    }
    options.push({ id: voice.identifier, label, detail, accent, rank: premium ? 0 : enhanced ? 1 : 2 });
  }
  return options
    .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, undefined, { numeric: true }))
    .map(({ rank: _rank, ...option }) => option);
}

// --- speaking -------------------------------------------------------------------------------------------------------

/** Speaks as Jarvis, in the chosen voice and tone */
export function speakAsJarvis(text: string, callbacks: Pick<Speech.SpeechOptions, 'onDone' | 'onError' | 'onStopped'> = {}) {
  const { accent, voiceId, tone } = current;
  const preset = TONES.find((item) => item.id === tone) ?? TONES[1];
  Speech.speak(text, {
    voice: voiceId ?? undefined,
    language: voiceId ? undefined : accent ?? undefined,
    rate: preset.rate,
    pitch: preset.pitch,
    ...callbacks,
  });
}

export function previewVoice() {
  void Speech.stop().then(() => speakAsJarvis(PREVIEW_LINE));
}
