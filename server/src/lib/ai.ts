import { z } from 'zod';

import { env } from '../env.js';

/**
 * Talking to the AI providers. Jarvis only ever uses free models: OpenRouter's free router, any OpenRouter model id
 * ending in ":free", or a few named Groq models. Anything else is refused, so the keys can't be spent on paid models.
 */
export const AUTO_MODEL = 'openrouter/free';
const FREE_MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/i;
const GROQ_PREFIX = 'groq:';
const GROQ_MODELS = new Set(['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']);

const SYSTEM_PROMPT =
  'You are Jarvis, a helpful AI assistant in a mobile app. Be clear, friendly, and concise. Ask a follow-up question when the request is unclear. Do not claim that you performed actions outside this chat. If you are uncertain, say so.';
/** Jarvis Code: the same assistant, set up for programming. In the app it can't see or change files. */
const CODE_PROMPT =
  'You are Jarvis Code, the programming mode of Jarvis. Help the user write, read, explain, review and fix code. Put code in fenced code blocks with the language named. Prefer the smallest change that solves the problem, and when changing existing code say which file and show the changed part with enough context to find it. Keep explanations short and after the code. If you need to see code, an error message or a file, ask for it. You cannot see or change the user\'s files or run commands here, so never claim to have done so, and say what you could not check.';
const SEARCH_PROMPT =
  'You can search the web. Search when the question is about news, recent or current events, people, organisations, prices, laws, products, or any fact you are not sure is up to date, and base your answer on what you find. Do not search for casual conversation, writing, coding, or maths. Do not paste web addresses into the answer: the app lists your sources under it.';

/** Groq models that can search the web with Groq's built-in browser tool */
const SEARCH_MODELS = new Set(['openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
/** What "Auto" uses when a message has no photo: a model that can search the web */
const AUTO_SEARCH_MODEL = 'groq:openai/gpt-oss-120b';

export function canSearch(model: string) {
  return model.startsWith('groq:') && SEARCH_MODELS.has(model.slice('groq:'.length));
}

/**
 * The model that actually answers. "Auto" answers with the web-searching Groq model when Groq is set up and the
 * message has no photo (Groq's models read text only); otherwise with OpenRouter's free router, as before.
 */
export function resolveModel(requested: string | undefined, request: { messages: { attachments?: { kind: string }[] }[] }) {
  if (requested && requested !== AUTO_MODEL) return requested;
  const hasPhoto = request.messages.some((turn) => turn.attachments?.some((item) => item.kind === 'image'));
  return env.GROQ_API_KEY && !hasPhoto ? AUTO_SEARCH_MODEL : AUTO_MODEL;
}

export function isAllowedModel(model: string) {
  if (model === AUTO_MODEL || FREE_MODEL_ID.test(model)) return true;
  return model.startsWith(GROQ_PREFIX) && GROQ_MODELS.has(model.slice(GROQ_PREFIX.length));
}

const MAX_TOTAL_LENGTH = 36_000;
const imageAttachment = z.object({
  kind: z.literal('image'),
  name: z.string().max(180),
  mimeType: z.literal('image/jpeg'),
  base64: z.string().min(1).max(1_500_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
});
const textAttachment = z.object({
  kind: z.literal('text'),
  name: z.string().max(180),
  mimeType: z.string().max(100),
  text: z.string().min(1).max(20_000),
});
const message = z.object({
  role: z.enum(['user', 'assistant']),
  // your messages are capped at 4,000 characters (checked below); Jarvis's own replies in the history can be longer
  content: z.string().max(40_000).transform((value) => value.trim()),
  attachments: z.array(z.discriminatedUnion('kind', [imageAttachment, textAttachment])).max(3).optional(),
});

/** The chat request: up to 14 messages ending with yours, optional project instructions and model */
export const chatRequest = z
  .object({
    messages: z.array(message).min(1).max(14),
    instructions: z.string().max(4_000).optional(),
    /** "code" answers as Jarvis Code */
    mode: z.enum(['chat', 'code']).optional(),
    model: z.string().max(120).refine(isAllowedModel, 'Jarvis can only use free models.').optional(),
    stream: z.boolean().optional(),
  })
  .superRefine((body, ctx) => {
    let total = 0;
    body.messages.forEach((turn, index) => {
      const attachments = turn.attachments ?? [];
      if (attachments.length && turn.role !== 'user') ctx.addIssue({ code: 'custom', path: ['messages', index], message: 'only your messages can have attachments' });
      if (turn.role === 'user' && turn.content.length > 4_000) ctx.addIssue({ code: 'custom', path: ['messages', index, 'content'], message: 'a message can be up to 4,000 characters' });
      if (!turn.content && attachments.length === 0) ctx.addIssue({ code: 'custom', path: ['messages', index], message: 'a message needs text or an attachment' });
      total += turn.content.length + attachments.reduce((sum, item) => sum + (item.kind === 'text' ? item.text.length : 0), 0);
    });
    if (total > MAX_TOTAL_LENGTH) ctx.addIssue({ code: 'custom', path: ['messages'], message: 'this chat is too long to send' });
    if (body.messages.at(-1)?.role !== 'user') ctx.addIssue({ code: 'custom', path: ['messages'], message: 'the last message must be yours' });
  });
export type ChatRequest = z.infer<typeof chatRequest>;

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type ProviderMessage = { role: 'system' | 'user' | 'assistant'; content: string | Part[] };

export function systemPrompt(instructions: string | undefined, model: string, mode: 'chat' | 'code' = 'chat') {
  // models don't know today's date on their own, so "latest" or "this year" would mean their training cut-off
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const base = `${mode === 'code' ? CODE_PROMPT : SYSTEM_PROMPT} Today is ${today} (UTC).${canSearch(model) ? ` ${SEARCH_PROMPT}` : ''}`;
  const trimmed = instructions?.trim();
  return trimmed
    ? `${base}\n\nThe user set these instructions for this project. Follow them in every reply unless they ask for something unsafe:\n${trimmed}`
    : base;
}

function providerMessages(request: ChatRequest, system: string, textOnly: boolean): ProviderMessage[] {
  return [
    { role: 'system', content: system },
    ...request.messages.map((turn): ProviderMessage => {
      const attachments = turn.attachments ?? [];
      if (!attachments.length) return { role: turn.role, content: turn.content };
      const parts: Part[] = [{ type: 'text', text: turn.content || 'Please help me with the attached item.' }];
      for (const item of attachments) {
        if (item.kind === 'text') parts.push({ type: 'text', text: `Attached text file: ${item.name}\n${item.text}` });
        else if (!textOnly) parts.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${item.base64}` } });
      }
      // Groq's models here read text only: attached text files are joined into the message
      return textOnly ? { role: turn.role, content: parts.map((part) => (part.type === 'text' ? part.text : '')).join('\n\n') } : { role: turn.role, content: parts };
    }),
  ];
}

/** Which provider and key a model needs; null when that provider isn't set up on this server */
export function providerFor(model: string) {
  if (model.startsWith(GROQ_PREFIX)) return env.GROQ_API_KEY ? { name: 'Groq', key: env.GROQ_API_KEY } : null;
  return env.OPENROUTER_API_KEY ? { name: 'OpenRouter', key: env.OPENROUTER_API_KEY } : null;
}

/** Asks a model for a reply. Throws only for network failures; provider errors come back as a non-ok response. */
export function askModel(model: string, request: ChatRequest, system: string, stream: boolean, signal: AbortSignal) {
  const provider = providerFor(model);
  if (!provider) return Promise.resolve(new Response(null, { status: 503 }));
  if (model.startsWith(GROQ_PREFIX)) {
    return fetch(`${env.GROQ_BASE_URL}/chat/completions`, {
      method: 'POST',
      signal,
      headers: { Authorization: `Bearer ${provider.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model.slice(GROQ_PREFIX.length),
        messages: providerMessages(request, system, true),
        temperature: 0.7,
        reasoning_effort: 'low',
        include_reasoning: stream,
        // the gpt-oss models search the web when they decide a question needs it (Groq runs the search)
        ...(canSearch(model) ? { tools: [{ type: 'browser_search' }], tool_choice: 'auto' } : {}),
        max_completion_tokens: 2_000,
        stream,
        ...(stream ? { stream_options: { include_usage: true } } : {}),
      }),
    });
  }
  return fetch(`${env.OPENROUTER_BASE_URL}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { Authorization: `Bearer ${provider.key}`, 'Content-Type': 'application/json', 'X-Title': 'Jarvis' },
    body: JSON.stringify({
      model,
      messages: providerMessages(request, system, false),
      temperature: 0.7,
      // the free models think before answering: keep it short, and only send the thinking along when streaming
      reasoning: { effort: 'low', exclude: !stream },
      max_tokens: 2_000,
      stream,
      usage: { include: true },
    }),
  });
}

/** What the app is told when a provider fails. Provider details stay in the server log, never in the app. */
export function failureMessage(status: number) {
  if (status === 429) return 'Free AI models are busy right now. Please try again shortly.';
  if (status === 503) return 'This model isn’t available on the server right now. Choose another model or try again later.';
  return 'The AI service could not complete the request. Please try again.';
}

const TOKENS_PER_IMAGE = 1_000;

/**
 * For when the provider doesn't report usage: about four characters per token for text, and a fixed amount per photo
 * (counting a photo's encoded bytes as text would wildly overcount)
 */
export function estimateTokens(request: ChatRequest, system: string, answer: string) {
  let characters = system.length + answer.length;
  let images = 0;
  for (const turn of request.messages) {
    characters += turn.content.length;
    for (const item of turn.attachments ?? []) {
      if (item.kind === 'text') characters += item.text.length;
      else images += 1;
    }
  }
  return Math.ceil(characters / 4) + images * TOKENS_PER_IMAGE;
}
