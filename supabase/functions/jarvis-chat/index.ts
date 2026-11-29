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

  // The 5-hour token budget (see the usage_windows migration). The database functions act for the signed-in user,
  // so they are called with the user's own session.
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const rpcHeaders = {
    apikey: request.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    Authorization: request.headers.get('Authorization') ?? '',
    'Content-Type': 'application/json',
  };
  const usage = await fetch(`${supabaseUrl}/rest/v1/rpc/jarvis_my_usage`, { method: 'POST', headers: rpcHeaders, body: '{}' })
    .then((response) => (response.ok ? response.json() : null))
    .then((rows) => (Array.isArray(rows) ? rows[0] : rows) as { used?: number; cap?: number; resets_at?: string | null } | null)
    .catch(() => null);
  // no answer about usage means no reply: failing open would let replies skip the limit and spend the API keys
  if (!usage || typeof usage.used !== 'number' || typeof usage.cap !== 'number') {
    return jsonResponse({ error: 'Jarvis couldn\u2019t check your usage right now. Please try again in a moment.' }, 503);
  }
  if (usage.used >= usage.cap) {
    return jsonResponse(
      {
        error: 'You\u2019ve used your Jarvis limit for these 5 hours.',
        limit: true,
        resetsAt: usage.resets_at ?? null,
      },
      429,
    );
  }
  let systemPromptLength: number | null = null;
  // what a reply used: the provider's count when it gives one, otherwise about four characters per token
  const estimateTokens = (answer: string) =>
    Math.ceil((JSON.stringify(chatMessages).length + (systemPromptLength ?? 0) + answer.length) / 4);
  const recordUsage = (tokens: number) =>
    fetch(`${supabaseUrl}/rest/v1/rpc/jarvis_add_usage`, {
      method: 'POST',
      headers: rpcHeaders,
      body: JSON.stringify({ p_tokens: Math.max(1, Math.round(tokens)) }),
    }).catch(() => undefined);

  // Optional instructions from the chat's project, written by the user.
  const rawInstructions = body?.instructions;
  if (rawInstructions !== undefined && (typeof rawInstructions !== 'string' || rawInstructions.length > MAX_INSTRUCTIONS_LENGTH)) {
    return jsonResponse({ error: 'Project instructions must be 4,000 characters or fewer.' }, 400);
  }
  const instructions = typeof rawInstructions === 'string' ? rawInstructions.trim() : '';
  const systemPrompt: string = instructions
    ? `${SYSTEM_PROMPT}\n\nThe user set these instructions for this project. Follow them in every reply unless they ask for something unsafe:\n${instructions}`
    : SYSTEM_PROMPT;
  systemPromptLength = systemPrompt.length;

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

  // `stream`: send the model's thinking and answer as they are written (the app shows them live)
  const wantsStream = body?.stream === true;

  const askGroq = (modelId: string, stream: boolean) => {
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
        include_reasoning: stream,
        max_completion_tokens: 2_000,
        stream,
        ...(stream ? { stream_options: { include_usage: true } } : {}),
      }),
    });
  };

  const ask = (modelId: string, stream = false) =>
    modelId.startsWith(GROQ_PREFIX) ? askGroq(modelId.slice(GROQ_PREFIX.length), stream) : fetch('https://openrouter.ai/api/v1/chat/completions', {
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
        // the free models all think before answering: keep it short, leave room for the answer, and only send the
        // thinking along when the app streams it
        reasoning: { effort: 'low', exclude: !stream },
        max_tokens: 2_000,
        stream,
        usage: { include: true },
      }),
    });

  const failureMessage = (status: number, detail: unknown) =>
    typeof detail === 'string'
      ? detail.slice(0, 360)
      : status === 429
        ? 'Free AI models are busy right now. Please try again shortly.'
        : 'The AI service could not complete the request. Please try again.';
  const reasonFor = (status: number, detail: unknown, ok: boolean) =>
    `${status}${typeof detail === 'string' ? `: ${detail.slice(0, 200)}` : !ok ? '' : ': empty reply'}`;

  if (wantsStream) {
    try {
      let usedModel = model;
      let fallbackReason: string | null = null;
      let upstream = await ask(model, true);
      // A chosen model that is busy or retired is swapped for Auto before anything is sent back.
      if (!upstream.ok && model !== AUTO_MODEL) {
        const failed = await upstream.json().catch(() => null);
        fallbackReason = reasonFor(upstream.status, failed?.error?.message, false);
        usedModel = AUTO_MODEL;
        upstream = await ask(AUTO_MODEL, true);
      }
      if (!upstream.ok || !upstream.body) {
        const failed = await upstream.json().catch(() => null);
        return jsonResponse({ error: failureMessage(upstream.status, failed?.error?.message) }, upstream.status === 429 ? 429 : 502);
      }

      // Server-sent events in, one JSON object per line out:
      //   {"t":"r","v":"…"} thinking   {"t":"c","v":"…"} answer   {"t":"done",…}   {"t":"error","message":"…"}
      const encoder = new TextEncoder();
      const upstreamBody = upstream.body;
      const out = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          const reader = upstreamBody.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = '';
          let content = '';
          let answeredBy: string | null = null;
          let usedTokens = 0;
          let failed = false;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += value;
              let newline: number;
              while ((newline = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, newline).trim();
                buffer = buffer.slice(newline + 1);
                if (!line.startsWith('data:')) continue;
                const data = line.slice(5).trim();
                if (!data || data === '[DONE]') continue;
                let chunk: Record<string, unknown>;
                try {
                  chunk = JSON.parse(data);
                } catch {
                  continue;
                }
                const error = chunk.error as { message?: unknown } | undefined;
                if (error) {
                  failed = true;
                  send({ t: 'error', message: failureMessage(0, error.message) });
                  continue;
                }
                if (typeof chunk.model === 'string') answeredBy = chunk.model;
                const reported = (chunk.usage ?? (chunk.x_groq as { usage?: unknown } | undefined)?.usage) as
                  | { total_tokens?: unknown }
                  | undefined;
                if (typeof reported?.total_tokens === 'number') usedTokens = reported.total_tokens;
                const delta = (chunk.choices as { delta?: Record<string, unknown> }[] | undefined)?.[0]?.delta;
                const thinking = delta?.reasoning ?? delta?.reasoning_content;
                if (typeof thinking === 'string' && thinking) send({ t: 'r', v: thinking });
                if (typeof delta?.content === 'string' && delta.content) {
                  content += delta.content;
                  send({ t: 'c', v: delta.content });
                }
              }
            }
            if (!failed) {
              if (!content.trim()) send({ t: 'error', message: 'The free model did not return a text response. Please try again.' });
              else {
                await recordUsage(usedTokens || estimateTokens(content));
                send({ t: 'done', model: answeredBy ?? usedModel, fellBack: usedModel !== model, ...(fallbackReason ? { fallbackReason } : {}) });
              }
            }
          } catch {
            send({ t: 'error', message: 'The connection to the AI service dropped. Please try again.' });
          }
          controller.close();
        },
      });
      return new Response(out, {
        headers: { ...corsHeaders, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    } catch {
      return jsonResponse({ error: 'Jarvis could not reach the AI service. Check your connection and try again.' }, 502);
    }
  }

  try {
    let usedModel = model;
    let openRouterResponse = await ask(model);
    let result = await openRouterResponse.json().catch(() => null);
    let reply = result?.choices?.[0]?.message?.content;
    // A chosen free model can be busy, retired or return nothing; then answer with the free router instead.
    const failed = !openRouterResponse.ok || typeof reply !== 'string' || !reply.trim();
    let fallbackReason: string | null = null;
    if (failed && model !== AUTO_MODEL) {
      fallbackReason = reasonFor(openRouterResponse.status, result?.error?.message, openRouterResponse.ok);
      usedModel = AUTO_MODEL;
      openRouterResponse = await ask(AUTO_MODEL);
      result = await openRouterResponse.json().catch(() => null);
      reply = result?.choices?.[0]?.message?.content;
    }

    if (!openRouterResponse.ok) {
      return jsonResponse(
        { error: failureMessage(openRouterResponse.status, result?.error?.message) },
        openRouterResponse.status === 429 ? 429 : 502,
      );
    }

    if (typeof reply !== 'string' || !reply.trim()) {
      return jsonResponse({ error: 'The free model did not return a text response. Please try again.' }, 502);
    }

    // `model` is the model that actually answered (the router names the one it picked); `fellBack` says the
    // chosen model was unavailable and the router answered instead
    const reportedTokens = result?.usage?.total_tokens;
    await recordUsage(typeof reportedTokens === 'number' ? reportedTokens : estimateTokens(reply));
    return jsonResponse({
      reply: reply.trim(),
      model: typeof result?.model === 'string' ? result.model : usedModel,
      fellBack: usedModel !== model,
      ...(fallbackReason ? { fallbackReason } : {}),
    });
  } catch {
    return jsonResponse({ error: 'Jarvis could not reach the AI service. Check your connection and try again.' }, 502);
  }
});
