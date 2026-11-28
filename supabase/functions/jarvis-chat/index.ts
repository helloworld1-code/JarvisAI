import 'jsr:@supabase/functions-js/edge-runtime.d.ts';

import { requireUser } from '../_shared/require-user.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SYSTEM_PROMPT = `You are Jarvis, a helpful AI assistant in a mobile app. Be clear, friendly, and concise. Ask a follow-up question when the request is unclear. Do not claim that you performed actions outside this chat. If you are uncertain, say so.`;
const MAX_MESSAGES = 14;
const MAX_MESSAGE_LENGTH = 4_000;
const MAX_FILE_TEXT_LENGTH = 20_000;
const MAX_IMAGE_BASE64_LENGTH = 1_500_000;
const MAX_ATTACHMENTS_PER_MESSAGE = 3;
const MAX_TOTAL_LENGTH = 36_000;
const MAX_INSTRUCTIONS_LENGTH = 4_000;
// Jarvis only uses free models: OpenRouter's free router, or any model whose id ends in ":free". Anything else is
// refused, so this function's API key can never be spent on a paid model.
const AUTO_MODEL = 'openrouter/free';
const FREE_MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/i;
const MAX_MODEL_ID_LENGTH = 120;
// A few popular open models run on Groq's free plan (with the same GROQ_API_KEY as voice transcription). Only these
// exact ids are allowed; the app sends them as "groq:<id>".
const GROQ_PREFIX = 'groq:';
const GROQ_MODELS = new Set(['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']);

type ChatRole = 'user' | 'assistant';
type OpenRouterContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };
type ChatMessage = { role: ChatRole; content: string | OpenRouterContentPart[] };

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function parseMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) {
    return null;
  }

  const messages: ChatMessage[] = [];
  let totalLength = 0;

  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return null;
    const record = entry as Record<string, unknown>;
    if (
      (record.role !== 'user' && record.role !== 'assistant') ||
      typeof record.content !== 'string'
    ) {
      return null;
    }

    const content = record.content.trim();
    if (content.length > MAX_MESSAGE_LENGTH) return null;
    totalLength += content.length;

    const rawAttachments = record.attachments === undefined ? [] : record.attachments;
    if (
      !Array.isArray(rawAttachments) ||
      rawAttachments.length > MAX_ATTACHMENTS_PER_MESSAGE ||
      (rawAttachments.length > 0 && record.role !== 'user') ||
      (!content && rawAttachments.length === 0)
    ) {
      return null;
    }

    const parts: OpenRouterContentPart[] = [];
    if (content) parts.push({ type: 'text', text: content });
    else if (rawAttachments.length > 0) {
      parts.push({ type: 'text', text: 'Please help me with the attached item.' });
    }

    for (const attachment of rawAttachments) {
      if (!attachment || typeof attachment !== 'object') return null;
      const item = attachment as Record<string, unknown>;
      if (typeof item.name !== 'string' || item.name.length > 180) return null;

      if (item.kind === 'image') {
        if (
          item.mimeType !== 'image/jpeg' ||
          typeof item.base64 !== 'string' ||
          item.base64.length === 0 ||
          item.base64.length > MAX_IMAGE_BASE64_LENGTH ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(item.base64)
        ) {
          return null;
        }
        parts.push({
          type: 'image_url',
          image_url: { url: `data:image/jpeg;base64,${item.base64}` },
        });
      } else if (item.kind === 'text') {
        if (
          typeof item.text !== 'string' ||
          item.text.length === 0 ||
          item.text.length > MAX_FILE_TEXT_LENGTH ||
          typeof item.mimeType !== 'string'
        ) {
          return null;
        }
        totalLength += item.text.length;
        parts.push({
          type: 'text',
          text: `Attached text file: ${item.name}\n${item.text}`,
        });
      } else {
        return null;
      }
    }

    if (totalLength > MAX_TOTAL_LENGTH) return null;
    messages.push({
      role: record.role,
      content: rawAttachments.length > 0 ? parts : content,
    });
  }

  if (messages.at(-1)?.role !== 'user') return null;
  return messages;
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to send a chat message.' }, 405);
  }

  const authFailure = await requireUser(request);
  if (authFailure) return jsonResponse({ error: authFailure.error }, authFailure.status);

  const apiKey = Deno.env.get('OPENROUTER_API_KEY');
  if (!apiKey) {
    return jsonResponse(
      { error: 'OpenRouter is not configured yet. Add OPENROUTER_API_KEY to Supabase Edge Function secrets.' },
      503,
    );
  }

  let requestBody: unknown;
  try {
    requestBody = await request.json();
  } catch {
    return jsonResponse({ error: 'The chat request was not valid JSON.' }, 400);
  }

  const body = requestBody as Record<string, unknown>;
  const chatMessages = parseMessages(body?.messages);
  if (!chatMessages) {
    return jsonResponse({ error: 'Send up to 14 chat messages with text or supported attachments.' }, 400);
  }

  // Optional instructions from the chat's project, written by the user.
  const rawInstructions = body?.instructions;
  if (rawInstructions !== undefined && (typeof rawInstructions !== 'string' || rawInstructions.length > MAX_INSTRUCTIONS_LENGTH)) {
    return jsonResponse({ error: 'Project instructions must be 4,000 characters or fewer.' }, 400);
  }
  const instructions = typeof rawInstructions === 'string' ? rawInstructions.trim() : '';
  const systemPrompt = instructions
    ? `${SYSTEM_PROMPT}\n\nThe user set these instructions for this project. Follow them in every reply unless they ask for something unsafe:\n${instructions}`
    : SYSTEM_PROMPT;

  // The model to use: "Auto" (the free router) unless a specific free model was chosen.
  const rawModel = body?.model;
  if (
    rawModel !== undefined &&
    (typeof rawModel !== 'string' ||
      rawModel.length > MAX_MODEL_ID_LENGTH ||
      (rawModel !== AUTO_MODEL &&
        !FREE_MODEL_ID.test(rawModel) &&
        !(rawModel.startsWith(GROQ_PREFIX) && GROQ_MODELS.has(rawModel.slice(GROQ_PREFIX.length)))))
  ) {
    return jsonResponse({ error: 'Jarvis can only use free models.' }, 400);
  }
  const model = typeof rawModel === 'string' ? rawModel : AUTO_MODEL;

  const askGroq = (modelId: string) => {
    const groqKey = Deno.env.get('GROQ_API_KEY');
    if (!groqKey) return Promise.resolve(new Response(JSON.stringify({ error: { message: 'Groq is not configured.' } }), { status: 503 }));
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelId,
        // Groq's models here read text only; attached text files are joined into the message
        messages: [
          { role: 'system', content: systemPrompt },
          ...chatMessages.map((message) => ({
            role: message.role,
            content: typeof message.content === 'string'
              ? message.content
              : message.content.map((part) => (part.type === 'text' ? part.text : '')).filter(Boolean).join('\n\n'),
          })),
        ],
        temperature: 0.7,
        reasoning_effort: 'low',
        include_reasoning: false,
        max_completion_tokens: 2_000,
      }),
    });
  };

  const ask = (modelId: string) =>
    modelId.startsWith(GROQ_PREFIX) ? askGroq(modelId.slice(GROQ_PREFIX.length)) : fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Jarvis',
      },
      body: JSON.stringify({
        model: modelId,
        messages: [{ role: 'system', content: systemPrompt }, ...chatMessages],
        temperature: 0.7,
        // the free models all think before answering; keep that short and out of the reply, and leave room for both
        reasoning: { effort: 'low', exclude: true },
        max_tokens: 2_000,
      }),
    });

  try {
    let usedModel = model;
    let openRouterResponse = await ask(model);
    let result = await openRouterResponse.json().catch(() => null);
    let reply = result?.choices?.[0]?.message?.content;
    // A chosen free model can be busy, retired or return nothing; then answer with the free router instead.
    const failed = !openRouterResponse.ok || typeof reply !== 'string' || !reply.trim();
    let fallbackReason: string | null = null;
    if (failed && model !== AUTO_MODEL) {
      const detail = result?.error?.message;
      fallbackReason = `${openRouterResponse.status}${typeof detail === 'string' ? `: ${detail.slice(0, 200)}` : !openRouterResponse.ok ? '' : ': empty reply'}`;
      usedModel = AUTO_MODEL;
      openRouterResponse = await ask(AUTO_MODEL);
      result = await openRouterResponse.json().catch(() => null);
      reply = result?.choices?.[0]?.message?.content;
    }

    if (!openRouterResponse.ok) {
      const detail = result?.error?.message;
      const message =
        typeof detail === 'string'
          ? detail.slice(0, 360)
          : openRouterResponse.status === 429
            ? 'Free AI models are busy right now. Please try again shortly.'
            : 'OpenRouter could not complete the request. Please try again.';
      return jsonResponse({ error: message }, openRouterResponse.status === 429 ? 429 : 502);
    }

    if (typeof reply !== 'string' || !reply.trim()) {
      return jsonResponse({ error: 'The free model did not return a text response. Please try again.' }, 502);
    }

    // `model` is the model OpenRouter actually used (the router names the one it picked); `fellBack` says the
    // chosen model was unavailable and the router answered instead
    return jsonResponse({
      reply: reply.trim(),
      model: typeof result?.model === 'string' ? result.model : usedModel,
      fellBack: usedModel !== model,
      ...(fallbackReason ? { fallbackReason } : {}),
    });
  } catch {
    return jsonResponse({ error: 'Jarvis could not reach OpenRouter. Check your connection and try again.' }, 502);
  }
});
