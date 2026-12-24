import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { env } from '../env.js';
import {
  AUTO_MODEL,
  AUTO_SEARCH_MODEL,
  askModel,
  canSearch,
  canUseSearchModel,
  chatRequest,
  estimateTokens,
  failureMessage,
  modelsToTry,
  researchFor,
  resolveModel,
  systemPrompt,
  type ChatRequest,
  type Research,
} from '../lib/ai.js';
import { overBudget } from '../lib/budget.js';
import { createCitationWriter, createSourceBook, droppedNote, type BrowserTool } from '../lib/citations.js';
import { createConcurrencyLimit, createLimiter } from '../lib/limiter.js';
import { looksMultiStep, planSteps, readRun, runResearch, RUN_MODEL, stopRun } from '../lib/research-run.js';
import { userId, type SignedIn } from '../lib/session.js';
import { addUsage, countExtraAiRequest, readUsage } from '../lib/usage.js';
import { id, readJson } from '../lib/validate.js';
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

const NO_SEARCH = 'Jarvis didn’t get to search the web for this. Please try again.';
const UNBACKED = 'Jarvis couldn’t back up an answer with the pages it read. Please try again.';
const NDJSON = { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' };

/** The end of the chat before your message, so a follow-up's research knows what "it" is */
function chatContext(request: ChatRequest) {
  return request.messages
    .slice(-3, -1)
    .map((turn) => `${turn.role === 'user' ? 'User' : 'Jarvis'}: ${turn.content.replace(/\[\d+\]/g, '').slice(0, 600)}`)
    .join('\n');
}

/**
 * A request with several things to look up runs as a research plan the app shows as a checklist. Answers null when the
 * planner finds it's really one question, so it gets a normal reply.
 *   {"t":"run","v":{…event}}  plan and step events    {"t":"src","v":{…}} a source cited for the first time
 *   {"t":"c","v":"…"} the final answer                {"t":"done",…}
 */
async function researchRun(c: Context<SignedIn>, owner: string, request: ChatRequest, text: string) {
  if (!streams.tryStart(owner)) return c.json({ error: 'Wait for the current reply to finish first.' }, 429);
  const context = chatContext(request);
  let planned: Awaited<ReturnType<typeof planSteps>> = { steps: [], tokens: 0 };
  try {
    planned = await planSteps(text, context, c.req.raw.signal);
  } catch {
    // answered normally
  }
  if (planned.tokens) await addUsage(owner, planned.tokens);
  if (planned.steps.length < 2) {
    streams.finish(owner);
    // the normal reply is a second model call for this message
    await countExtraAiRequest(owner);
    return null;
  }
  const encoder = new TextEncoder();
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: Record<string, unknown>) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };
      void runResearch({
        owner,
        request: text,
        context,
        instructions: request.instructions,
        steps: planned.steps,
        emit: (event) => send({ t: 'run', v: event }),
        source: (source) => send({ t: 'src', v: source }),
        answer: (piece) => send({ t: 'c', v: piece }),
        extraRequest: () => countExtraAiRequest(owner),
        tokens: (count) => addUsage(owner, count),
      })
        .catch(() => send({ t: 'error', message: 'The research run broke off. Please try again.' }))
        .finally(() => {
          streams.finish(owner);
          send({ t: 'done', model: RUN_MODEL, fellBack: false });
          open = false;
          try {
            controller.close();
          } catch {
            // the app already went away
          }
        });
    },
    cancel() {
      // the app went away (a refresh, or it closed): the run carries on, and the app picks it up from /chat/runs/:id
      open = false;
    },
  });
  return new Response(body, { headers: NDJSON });
}

ai.get('/usage', async (c) => c.json(await readUsage(userId(c))));

ai.post('/chat', async (c) => {
  const owner = userId(c);
  if (!chatLimit.allow(owner)) return c.json({ error: 'You’re sending messages very fast. Wait a moment and try again.' }, 429);
  const request = await readJson(c, chatRequest);
  if (request instanceof Response) return request;
  const blocked = await overBudget(c, owner);
  if (blocked) return blocked;

  // apps that show checked citations: [n] in the text and a Sources list; older apps get the Markdown list as before
  const citing = request.citations === true;
  const text = request.messages.at(-1)?.content ?? '';
  if (citing && request.runs && request.stream && request.mode !== 'code' && canUseSearchModel(request) && looksMultiStep(text)) {
    const run = await researchRun(c, owner, request, text);
    if (run) return run;
  }

  // "Auto" (no model chosen) answers with a model that can search the web when it can; see resolveModel
  const chosen = request.model ?? AUTO_MODEL;
  let model = resolveModel(request.model, request);
  // whether this reply searches the web: see researchFor (older apps leave it to the model, as before)
  let { research, asked } = citing ? researchFor(request) : { research: 'auto' as Research, asked: false };
  if (research === 'required' && !canSearch(model)) {
    // you asked for a search with a model that can't: this reply comes from the one that can, when the message allows it
    if (asked && canUseSearchModel(request)) model = AUTO_SEARCH_MODEL;
    else research = 'auto';
  }
  const systemFor = (answering: string) => systemPrompt(request.instructions, answering, request.mode, research, citing);
  const system = systemFor(model);
  // stop asking the provider as soon as the app goes away (e.g. the Stop button), so nothing more is spent
  const upstreamAbort = new AbortController();
  c.req.raw.signal.addEventListener('abort', () => upstreamAbort.abort(), { once: true });

  const candidates = modelsToTry(model, request, research);
  /** The first answer from the models in turn: one that's busy, retired or unavailable leaves it to the next */
  const askInTurn = async (stream: boolean, from = 0) => {
    for (let index = from; ; index++) {
      const usedModel = candidates[index]!;
      const last = index === candidates.length - 1;
      let status = 0;
      try {
        const response = await askModel(usedModel, request, systemFor(usedModel), stream, upstreamAbort.signal, research !== 'off');
        if (response.ok || last) return { response, usedModel, index };
        status = response.status;
        await logFailure(usedModel, response);
      } catch (error) {
        // the app went away, or no model could be reached
        if (last || upstreamAbort.signal.aborted) throw error;
        console.warn(`[ai] ${usedModel} could not be reached`);
      }
      // a model whose allowance is used up did no work, so that doesn't count toward your day
      if (status !== 429) await countExtraAiRequest(owner);
    }
  };
  // the app says "another model answered" only when you picked one yourself; under Auto that's Auto's business
  const fellBackFrom = (usedModel: string) => chosen !== AUTO_MODEL && usedModel !== model;

  if (!request.stream) {
    try {
      let { response, usedModel, index } = await askInTurn(false);
      let result = (response.ok ? await response.json().catch(() => null) : null) as Completion | null;
      let reply = result?.choices?.[0]?.message?.content;
      if (response.ok && (typeof reply !== 'string' || !reply.trim()) && index < candidates.length - 1) {
        // it answered with nothing: one more try, with the next model
        await countExtraAiRequest(owner);
        ({ response, usedModel, index } = await askInTurn(false, index + 1));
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
      if (citing) {
        // each citation checked against the page it names; sentences no page backs are left out
        const book = createSourceBook();
        for (const tool of (result?.choices?.[0]?.message?.executed_tools ?? []) as BrowserTool[]) book.add(tool);
        // only when you asked for a search in so many words: a short message guessed to be a topic may just be chat
        if (asked && research === 'required' && canSearch(usedModel) && !book.browsed) return c.json({ error: NO_SEARCH }, 502);
        const writer = createCitationWriter(book, 'marks');
        const checked = (writer.push(reply) + writer.flush()).trim();
        if (!checked) return c.json({ error: UNBACKED }, 502);
        return c.json({
          reply: checked + droppedNote(writer.dropped),
          sources: book.sources,
          model: typeof result?.model === 'string' ? result.model : usedModel,
          fellBack: fellBackFrom(usedModel),
        });
      }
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
    const { response, usedModel } = await askInTurn(true);
    if (!response.ok || !response.body) {
      await logFailure(usedModel, response);
      release();
      return c.json({ error: failureMessage(response.status) }, response.status === 429 ? 429 : 502);
    }
    const upstreamBody = response.body;
    const encoder = new TextEncoder();

    // Server-sent events in, one JSON object per line out:
    //   {"t":"r","v":"…"} thinking   {"t":"c","v":"…"} answer   {"t":"done",…}   {"t":"error","message":"…"}
    // and for apps that show citations:
    //   {"t":"s","v":"search","q":"…"} / {"t":"s","v":"read","site":"…"} while it searches or reads a page
    //   {"t":"src","v":{id,title,publisher,domain,url,faviconUrl}} a source the first time the answer cites it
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
        // older apps: what it browsed, and the reply with its citation marks taken out as it streams
        const browsed: ExecutedTool[] = [];
        const citations = createCitationFilter();
        // apps that show citations: each mark checked against its page, renumbered, and its source sent when first cited
        const book = createSourceBook((source) => send({ t: 'src', v: source }));
        const writer = createCitationWriter(book, 'marks');
        let looked = false;
        let skipped = false;
        const sendAnswer = (text: string) => {
          if (!text) return;
          content += text;
          send({ t: 'c', v: text });
        };
        try {
          reading: while (true) {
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
                for (const tool of tools as BrowserTool[]) {
                  if (citing) {
                    looked = true;
                    // a step is reported once when it starts (no output yet) and again with what it found
                    if (typeof tool.output === 'string' && tool.output) {
                      book.add(tool);
                      // the app shows "Searching the web…" only while a search or page read is actually running
                      send({ t: 's', v: 'idle' });
                    } else {
                      const step = book.describe(tool);
                      if (step?.kind === 'search') send({ t: 's', v: 'search', q: step.query });
                      else if (step) send({ t: 's', v: 'read', site: step.site });
                    }
                    continue;
                  }
                  browsed.push(tool as ExecutedTool);
                  // shown in the thinking area while it searches
                  const note = browsingNote(tool as ExecutedTool);
                  if (note) send({ t: 'r', v: note });
                }
              }
              if (typeof delta?.content === 'string' && delta.content) {
                if (citing && asked && research === 'required' && canSearch(usedModel) && !looked && !content) {
                  // it started answering without looking anything up: stop rather than answer from memory
                  skipped = true;
                  upstreamAbort.abort();
                  break reading;
                }
                sendAnswer(citing ? writer.push(delta.content) : citations.push(delta.content));
              }
            }
          }
          if (skipped) {
            failed = true;
            console.warn(`[ai] ${usedModel} answered without searching`);
            send({ t: 'error', message: NO_SEARCH });
          } else if (citing) {
            sendAnswer(writer.flush());
            if (!failed && content.trim()) sendAnswer(droppedNote(writer.dropped));
          } else {
            sendAnswer(citations.flush());
            if (!failed && content.trim()) sendAnswer(sourcesFooter(collectSources(browsed)));
          }
          if (!failed) {
            if (!content.trim()) send({ t: 'error', message: citing && writer.dropped ? UNBACKED : 'The free model did not return a text response. Please try again.' });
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
    return new Response(out, { headers: NDJSON });
  } catch {
    release();
    return c.json({ error: 'Jarvis could not reach the AI service. Please try again.' }, 502);
  }
});

/** A research run's events after the ones the app has: how the app picks a run up again after a refresh */
ai.get('/chat/runs/:id', async (c) => {
  const runId = id.safeParse(c.req.param('id'));
  if (!runId.success) return c.json({ error: 'Not found.' }, 404);
  const after = Math.max(0, Number.parseInt(c.req.query('after') ?? '0', 10) || 0);
  const run = await readRun(runId.data, userId(c), after);
  return run ? c.json(run) : c.json({ error: 'Not found.' }, 404);
});

/** Stop pressed during a research run (closing the app doesn't stop it; this does) */
ai.post('/chat/runs/:id/stop', async (c) => {
  const runId = id.safeParse(c.req.param('id'));
  return c.json({ stopping: runId.success ? stopRun(runId.data, userId(c)) : false });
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
