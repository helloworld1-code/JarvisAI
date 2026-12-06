import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * The AI models Jarvis can answer with: three popular open models on Groq's free plan, then OpenRouter's free models
 * (checked against openrouter.ai/api/v1/models and console.groq.com/docs/models in November 2026). The chat function accepts any id ending in ":free", so a model OpenRouter retires falls back to
 * Auto on the server instead of failing.
 */

export const AUTO_MODEL_ID = 'openrouter/free';

export type JarvisModel = {
  id: string;
  name: string;
  maker: string;
  detail: string;
  /** reads images you attach */
  images: boolean;
};

export const FREE_MODELS: JarvisModel[] = [
  // popular open models on Groq's free plan (rate limited); the chat function sends "groq:" ids to Groq
  { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', maker: 'OpenAI', detail: 'By OpenAI. Fast, and searches the web', images: false },
  { id: 'groq:qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', maker: 'Alibaba', detail: 'By Alibaba. Popular all-rounder', images: false },
  { id: 'groq:openai/gpt-oss-20b', name: 'GPT-OSS 20B', maker: 'OpenAI', detail: 'By OpenAI. Smaller, very fast, searches the web', images: false },
  { id: 'google/gemma-4-31b-it:free', name: 'Gemma 4 31B', maker: 'Google', detail: 'Strong all-rounder that also reads images', images: true },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'Nemotron 3 Ultra', maker: 'NVIDIA', detail: 'Largest model here, for hard questions', images: false },
  { id: 'baidu/ernie-5.5-flash-preview:free', name: 'ERNIE 5.5 Flash', maker: 'Baidu', detail: 'Fast, good at research and writing', images: false },
  { id: 'google/gemma-4-26b-a4b-it:free', name: 'Gemma 4 26B', maker: 'Google', detail: 'Quicker Gemma that also reads images', images: true },
  { id: 'nvidia/nemotron-3.5-super-vl:free', name: 'Nemotron 3.5 Super VL', maker: 'NVIDIA', detail: 'Reads images, documents and screenshots', images: true },
  { id: 'nvidia/nemotron-3.5-lightning:free', name: 'Nemotron 3.5 Lightning', maker: 'NVIDIA', detail: 'Built for speed', images: false },
  { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', name: 'Nemotron 3 Nano Omni', maker: 'NVIDIA', detail: 'Small model that reads images', images: true },
  { id: 'particle-ai/particle-1:free', name: 'Particle-1', maker: 'Particle AI', detail: 'Made for coding', images: true },
  { id: 'recursive/flint-v1.0:free', name: 'Flint', maker: 'Recursive', detail: 'Made for coding', images: false },
  { id: 'liquid/lfm-3-1.7b:free', name: 'LFM3 1.7B', maker: 'LiquidAI', detail: 'Tiny and quick, for simple tasks', images: false },
];

/** Where a model runs: the Groq ones are grouped together in the picker */
export function modelGroup(model: JarvisModel) {
  return model.id.startsWith('groq:') ? 'Groq' : model.maker;
}

export function modelById(id: string | null | undefined) {
  return FREE_MODELS.find((model) => model.id === id);
}

/** A friendly name for whatever model id the server says answered */
export function modelName(id: string | null | undefined) {
  if (!id) return 'a free model';
  if (id === AUTO_MODEL_ID) return 'Auto';
  return modelById(id)?.name ?? modelById(`${id}:free`)?.name ?? modelById(`groq:${id}`)?.name ?? id.split('/').pop()?.replace(/:free$/, '') ?? id;
}

// --- the saved choice: Auto (Jarvis picks a free model each message) or one model you picked --------------------

export type ModelChoice = { mode: 'auto' | 'manual'; modelId: string };

const STORAGE_KEY = '@jarvis/model-choice';
const DEFAULT: ModelChoice = { mode: 'auto', modelId: FREE_MODELS[0].id };
let current: ModelChoice = DEFAULT;
let loaded = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (!stored) return;
        const parsed = JSON.parse(stored) as Partial<ModelChoice>;
        current = {
          mode: parsed.mode === 'manual' ? 'manual' : 'auto',
          modelId: modelById(parsed.modelId) ? (parsed.modelId as string) : DEFAULT.modelId,
        };
        for (const notify of listeners) notify();
      })
      .catch(() => undefined);
  }
  return () => listeners.delete(listener);
}

export function getModelChoice() {
  return current;
}

export function setModelChoice(next: ModelChoice) {
  current = next;
  for (const notify of listeners) notify();
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
}

export function useModelChoice() {
  return useSyncExternalStore(subscribe, getModelChoice, () => DEFAULT);
}

/**
 * The model id to send for a message: the free router in Auto, else the picked model. A picked model that can't
 * read images hands a message with an image to Auto.
 */
export function modelForMessage(choice: ModelChoice, hasImage: boolean) {
  if (choice.mode === 'auto') return AUTO_MODEL_ID;
  const model = modelById(choice.modelId);
  if (!model || (hasImage && !model.images)) return AUTO_MODEL_ID;
  return model.id;
}
