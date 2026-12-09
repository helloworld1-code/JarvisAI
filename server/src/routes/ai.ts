import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { env } from '../env.js';
import { AUTO_MODEL, askModel, chatRequest, estimateTokens, failureMessage, resolveModel, systemPrompt } from '../lib/ai.js';
import { createConcurrencyLimit, createLimiter } from '../lib/limiter.js';
import { userId, type SignedIn } from '../lib/session.js';
import { addUsage, countExtraAiRequest, dailyLimitMessage, readUsage, takeAiRequest } from '../lib/usage.js';
import { readJson } from '../lib/validate.js';
import { browsingNote, collectSources, createCitationFilter, sourcesFooter, stripCitations, type ExecutedTool } from '../lib/web-search.js';

/** Chat replies, voice transcription and the usage meter (was the jarvis-chat and jarvis-transcribe functions) */
export const ai = new Hono<SignedIn>();

const chatLimit = createLimiter(20, 60_000);
const voiceLimit = createLimiter(10, 60_000);
const streams = createConcurrencyLimit(2);

const AUDIO_TOKENS_PER_SECOND = 50;
const AUDIO_TYPES: Record<string, string> = {
  'audio/m4a': 'm4a',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'm4a',
  'audio/webm': 'webm',
  'audio/wav': 'wav',
  'audio/mpeg': 'mp3',
};
const voiceRequest = z.object({
  // about 4.5 MB of audio: several minutes of the app's mono recordings
  audio: z.string().min(1).max(6_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/, 'send the recording as base64'),
  mimeType: z.string().refine((value) => value in AUDIO_TYPES, 'unsupported recording type').default('audio/m4a'),
  language: z.string().regex(/^[a-z]{2}$/).optional(),
});

/** Provider details go to the server log only (no message content is logged) */
async function logFailure(what: string, response: Response) {
  const detail = (await response.json().catch(() => null)) as { error?: { message?: unknown } } | null;
  const message = typeof detail?.error?.message === 'string' ? `: ${detail.error.message.slice(0, 200)}` : '';
  console.warn(`[ai] ${what} answered ${response.status}${message}`);
}

type Completion = {
  choices?: { message?: { content?: unknown; executed_tools?: ExecutedTool[] } }[];
  model?: unknown;
  usage?: { total_tokens?: unknown };
};

async function overBudget(c: Context<SignedIn>, owner: string) {
  const usage = await readUsage(owner);
  if (usage.used >= usage.cap) {
    return c.json({ error: 'You’ve used your Jarvis limit for these 5 hours.', limit: true, resetsAt: usage.resetsAt }, 429);
  }
  // the daily limits: checked last, so a refused request isn't counted
  const daily = await takeAiRequest(owner);
  return daily ? c.json({ error: dailyLimitMessage(daily), daily }, 429) : null;
}

ai.get('/usage', async (c) => c.json(await readUsage(userId(c))));

ai.post('/chat', async (c) => {
  const owner = userId(c);
  if (!chatLimit.allow(owner)) return c.json({ error: 'You’re sending messages very fast. Wait a moment and try again.' }, 429);
  const request = await readJson(c, chatRequest);
  if (request instanceof Response) return request;
  const blocked = await overBudget(c, owner);
  if (blocked) return blocked;

  // "Auto" (no model chosen) answers with a model that can search the web when it can; see resolveModel
  const chosen = request.model ?? AUTO_MODEL;
  const model = resolveModel(request.model, request);
  const systemFor = (answering: string) => systemPrompt(request.instructions, answering, request.mode);
  const system = systemFor(model);
  // stop asking the provider as soon as the app goes away (e.g. the Stop button), so nothing more is spent
  const upstreamAbort = new AbortController();
  c.req.raw.signal.addEventListener('abort', () => upstreamAbort.abort(), { once: true });

  /** The chosen model first; if it's busy, retired or unavailable, the free router answers instead */
  const askWithFallback = async (stream: boolean) => {
    let usedModel = model;
    let response = await askModel(model, request, system, stream, upstreamAbort.signal);
    if (!response.ok && model !== AUTO_MODEL) {
      await logFailure(model, response);
      usedModel = AUTO_MODEL;
      await countExtraAiRequest(owner);
      response = await askModel(AUTO_MODEL, request, systemFor(AUTO_MODEL), stream, upstreamAbort.signal);
    }
    return { response, usedModel };
  };
  // the app says "another model answered" only when you picked one yourself; under Auto that's Auto's business
  const fellBackFrom = (usedModel: string) => chosen !== AUTO_MODEL && usedModel !== model;

  if (!request.stream) {
    try {
      let { response, usedModel } = await askWithFallback(false);
      let result = (response.ok ? await response.json().catch(() => null) : null) as Completion | null;
      let reply = result?.choices?.[0]?.message?.content;
      if (response.ok && (typeof reply !== 'string' || !reply.trim()) && usedModel !== AUTO_MODEL) {
        usedModel = AUTO_MODEL;
        await countExtraAiRequest(owner);
        response = await askModel(AUTO_MODEL, request, systemFor(AUTO_MODEL), false, upstreamAbort.signal);
        result = (response.ok ? await response.json().catch(() => null) : null) as Completion | null;
        reply = result?.choices?.[0]?.message?.content;
      }
      if (!response.ok) {
        await logFailure(usedModel, response);
        return c.json({ error: failureMessage(response.status) }, response.status === 429 ? 429 : 502);
      }
      if (typeof reply !== 'string' || !reply.trim()) return c.json({ error: 'The free model did not return a text response. Please try again.' }, 502);
      const reported = result?.usage?.total_tokens;
      await addUsage(owner, typeof reported === 'number' ? reported : estimateTokens(request, system, reply));
      // web search: the reply without its citation marks, then the pages it used
      const sources = collectSources(result?.choices?.[0]?.message?.executed_tools ?? []);
      return c.json({
        reply: stripCitations(reply).trim() + sourcesFooter(sources),
        model: typeof result?.model === 'string' ? result.model : usedModel,
        fellBack: fellBackFrom(usedModel),
      });
    } catch {
      return c.json({ error: 'Jarvis could not reach the AI service. Please try again.' }, 502);
    }
  }

  if (!streams.tryStart(owner)) return c.json({ error: 'Wait for the current reply to finish first.' }, 429);
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      streams.finish(owner);
    }
  };

  try {
    const { response, usedModel } = await askWithFallback(true);
    if (!response.ok || !response.body) {
      await logFailure(usedModel, response);
      release();
      return c.json({ error: failureMessage(response.status) }, response.status === 429 ? 429 : 502);
    }
    const upstreamBody = response.body;
    const encoder = new TextEncoder();

    // Server-sent events in, one JSON object per line out:
    //   {"t":"r","v":"…"} thinking   {"t":"c","v":"…"} answer   {"t":"done",…}   {"t":"error","message":"…"}
    const out = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: Record<string, unknown>) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            // the app already went away
          }
        };
        const reader = upstreamBody.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        let content = '';
        let answeredBy: string | null = null;
        let reportedTokens = 0;
        let failed = false;
        let recorded = false;
        // web search: what it browsed, and the reply with its citation marks taken out as it streams
        const browsed: ExecutedTool[] = [];
        const citations = createCitationFilter();
        const sendAnswer = (text: string) => {
          if (!text) return;
          content += text;
          send({ t: 'c', v: text });
        };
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
                chunk = JSON.parse(data) as Record<string, unknown>;
              } catch {
                continue;
              }
              if (chunk.error) {
                failed = true;
                console.warn(`[ai] ${usedModel} stream error`);
                send({ t: 'error', message: failureMessage(0) });
                continue;
              }
              if (typeof chunk.model === 'string') answeredBy = chunk.model;
              const usage = (chunk.usage ?? (chunk.x_groq as { usage?: unknown } | undefined)?.usage) as { total_tokens?: unknown } | undefined;
              if (typeof usage?.total_tokens === 'number') reportedTokens = usage.total_tokens;
              const delta = (chunk.choices as { delta?: Record<string, unknown> }[] | undefined)?.[0]?.delta;
              const thinking = delta?.reasoning ?? delta?.reasoning_content;
              if (typeof thinking === 'string' && thinking) send({ t: 'r', v: thinking });
              const tools = delta?.executed_tools;
              if (Array.isArray(tools)) {
                for (const tool of tools as ExecutedTool[]) {
                  browsed.push(tool);
                  // shown in the thinking area while it searches
                  const note = browsingNote(tool);
                  if (note) send({ t: 'r', v: note });
                }
              }
              if (typeof delta?.content === 'string' && delta.content) sendAnswer(citations.push(delta.content));
            }
          }
          sendAnswer(citations.flush());
          if (!failed && content.trim()) sendAnswer(sourcesFooter(collectSources(browsed)));
          if (!failed) {
            if (!content.trim()) send({ t: 'error', message: 'The free model did not return a text response. Please try again.' });
            else {
              await addUsage(owner, reportedTokens || estimateTokens(request, system, content));
              recorded = true;
              send({ t: 'done', model: answeredBy ?? usedModel, fellBack: fellBackFrom(usedModel) });
            }
          }
        } catch {
          if (!upstreamAbort.signal.aborted) send({ t: 'error', message: 'The connection to the AI service dropped. Please try again.' });
        } finally {
          // what was already written counts, even when the reply was stopped or broke off
          if (!recorded && (content || reportedTokens)) {
            await addUsage(owner, reportedTokens || estimateTokens(request, system, content)).catch(() => undefined);
          }
          release();
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
      cancel() {
        upstreamAbort.abort();
      },
    });
    return new Response(out, {
      headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' },
    });
  } catch {
    release();
    return c.json({ error: 'Jarvis could not reach the AI service. Please try again.' }, 502);
  }
});

ai.post('/transcribe', async (c) => {
  const owner = userId(c);
  if (!voiceLimit.allow(owner)) return c.json({ error: 'Too many recordings at once. Wait a moment and try again.' }, 429);
  const request = await readJson(c, voiceRequest);
  if (request instanceof Response) return request;
  const blocked = await overBudget(c, owner);
  if (blocked) return blocked;
  if (!env.GROQ_API_KEY) return c.json({ error: 'Voice transcription isn’t available on the server right now.' }, 503);

  const bytes = Buffer.from(request.audio, 'base64');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: request.mimeType }), `voice.${AUDIO_TYPES[request.mimeType]}`);
  form.append('model', 'whisper-large-v3-turbo');
  // verbose_json also reports the recording's length, which is what counts toward the budget
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (request.language) form.append('language', request.language);

  try {
    const response = await fetch(`${env.GROQ_BASE_URL}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: form,
      signal: c.req.raw.signal,
    });
    if (!response.ok) {
      await logFailure('voice transcription', response);
      const busy = response.status === 429;
      return c.json({ error: busy ? 'Voice transcription is busy right now. Please try again shortly.' : 'Jarvis could not transcribe that recording. Please try again.' }, busy ? 429 : 502);
    }
    const result = (await response.json().catch(() => null)) as { text?: unknown; duration?: unknown } | null;
    // the length Whisper reports, or about 8 KB of compressed audio per second when it doesn't
    const seconds = typeof result?.duration === 'number' ? result.duration : bytes.length / 8_000;
    await addUsage(owner, seconds * AUDIO_TOKENS_PER_SECOND);
    return c.json({ text: typeof result?.text === 'string' ? result.text.trim() : '' });
  } catch {
    return c.json({ error: 'Jarvis could not reach the transcription service. Please try again.' }, 502);
  }
});
