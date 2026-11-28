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

/**
 * Languages besides English. Picking one makes Jarvis answer in it in voice mode, so the voice reads words it knows.
 * They are always offered; a phone without a voice for one uses its default voice until one is installed.
 */
export const OTHER_LANGUAGES: { code: string; name: string; replyIn: string; preview: string }[] = [
  { code: 'zh-CN', name: 'Chinese', replyIn: 'Mandarin Chinese, written in Simplified Chinese', preview: '你好，我是 Jarvis。我们聊天的时候，我就是这个声音。' },
  { code: 'zh-TW', name: 'Chinese (Taiwan)', replyIn: 'Mandarin Chinese, written in Traditional Chinese', preview: '你好，我是 Jarvis。我們聊天的時候，我就是這個聲音。' },
  { code: 'zh-HK', name: 'Cantonese', replyIn: 'Cantonese, written in Traditional Chinese', preview: '你好，我係 Jarvis。我哋傾偈嘅時候，我就係呢個聲。' },
  { code: 'ja-JP', name: 'Japanese', replyIn: 'Japanese', preview: 'こんにちは、Jarvisです。お話しするときは、この声でお答えします。' },
  { code: 'ko-KR', name: 'Korean', replyIn: 'Korean', preview: '안녕하세요, 저는 Jarvis예요. 대화할 때 이 목소리로 말할게요.' },
  { code: 'fil-PH', name: 'Tagalog', replyIn: 'Tagalog (Filipino)', preview: 'Kumusta, ako si Jarvis. Ganito ang boses ko kapag nag-uusap tayo.' },
];

/** The device's language tag for a voice, matched to the languages above ("tl" and "ja" → "fil-PH" and "ja-JP") */
function languageOf(raw: string): string | null {
  const tag = normalizeLanguage(raw);
  const [lang] = tag.split('-');
  if (lang === 'en') return tag;
  if (lang === 'tl' || lang === 'fil') return 'fil-PH';
  if (lang === 'ja') return 'ja-JP';
  if (lang === 'ko') return 'ko-KR';
  return OTHER_LANGUAGES.some((language) => language.code === tag) ? tag : null;
}

function otherLanguage(accent: string | null) {
  return OTHER_LANGUAGES.find((language) => language.code === accent);
}

/** The language voice mode should answer in, when it isn't English */
export function replyLanguage(): string | undefined {
  return otherLanguage(current.accent)?.replyIn;
}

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
  const language = otherLanguage(accent);
  if (language) return language.name;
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

/** English, Chinese, Japanese, Korean and Tagalog voices on this device, best first, without iPhone's novelty voices (Bells, Zarvox…) */
export async function listVoices(): Promise<VoiceOption[]> {
  let voices: Speech.Voice[] = [];
  try {
    voices = await Speech.getAvailableVoicesAsync();
  } catch {
    return [];
  }
  let english = voices.filter((voice) => languageOf(voice.language) !== null);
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
    const accent = languageOf(voice.language) ?? normalizeLanguage(voice.language);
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
  const line = otherLanguage(current.accent)?.preview ?? PREVIEW_LINE;
  void Speech.stop().then(() => speakAsJarvis(line));
}
