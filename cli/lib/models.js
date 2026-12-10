// The AI models Jarvis can answer with: the same list as the app's model picker (src/lib/jarvis-models.ts).
// The server only accepts free models, so a model that's retired falls back to Auto there instead of failing.
export const MODELS = [
  { id: undefined, name: 'Auto', detail: 'Jarvis picks a free model for each message' },
  { id: 'groq:openai/gpt-oss-120b', name: 'GPT-OSS 120B', detail: 'Groq · by OpenAI · fast, searches the web' },
  { id: 'groq:qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', detail: 'Groq · by Alibaba · popular all-rounder' },
  { id: 'groq:openai/gpt-oss-20b', name: 'GPT-OSS 20B', detail: 'Groq · by OpenAI · smaller, very fast' },
  { id: 'google/gemma-4-31b-it:free', name: 'Gemma 4 31B', detail: 'Google · strong all-rounder' },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', name: 'Nemotron 3 Ultra', detail: 'NVIDIA · largest, for hard questions' },
  { id: 'baidu/ernie-5.5-flash-preview:free', name: 'ERNIE 5.5 Flash', detail: 'Baidu · research and writing' },
  { id: 'google/gemma-4-26b-a4b-it:free', name: 'Gemma 4 26B', detail: 'Google · quicker Gemma' },
  { id: 'nvidia/nemotron-3.5-lightning:free', name: 'Nemotron 3.5 Lightning', detail: 'NVIDIA · built for speed' },
  { id: 'particle-ai/particle-1:free', name: 'Particle-1', detail: 'Particle AI · made for coding' },
  { id: 'recursive/flint-v1.0:free', name: 'Flint', detail: 'Recursive · made for coding' },
  { id: 'liquid/lfm-3-1.7b:free', name: 'LFM3 1.7B', detail: 'LiquidAI · tiny and quick' },
];

export const modelLabel = (id) => (id ? (MODELS.find((model) => model.id === id)?.name ?? id) : 'Auto');
