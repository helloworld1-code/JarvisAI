import { Hono } from 'hono';

import { env } from '../env.js';
import { overBudgetUncounted } from '../lib/budget.js';
import { CODE_MODELS, agentPrompt, askCodeModel, codeStepRequest, readCodeStep } from '../lib/code-agent.js';
import { createConcurrencyLimit, createLimiter } from '../lib/limiter.js';
import { userId, type SignedIn } from '../lib/session.js';
import { addUsage, countExtraAiRequest } from '../lib/usage.js';
import { readJson } from '../lib/validate.js';

/** Jarvis Code in the desktop app: one step of a task at a time (see lib/code-agent.ts) */
export const code = new Hono<SignedIn>();

const stepLimit = createLimiter(12, 60_000);
// one step at a time per person: a task is a sequence, so two at once would only be a bug or abuse
const running = createConcurrencyLimit(1);

/** Seconds until the provider's per-minute allowance has room again (Groq sends retry-after), kept between 3 and 90 */
function retryAfterSeconds(response: Response) {
  const seconds = Number.parseFloat(response.headers.get('retry-after') ?? '');
  return Math.min(90, Math.max(3, Number.isFinite(seconds) ? Math.ceil(seconds) : 20));
}

async function providerError(model: string, response: Response) {
  const detail = (await response.json().catch(() => null)) as { error?: { message?: unknown; code?: unknown } } | null;
  const message = typeof detail?.error?.message === 'string' ? `: ${detail.error.message.slice(0, 200)}` : '';
  console.warn(`[code] ${model} answered ${response.status}${message}`);
  return typeof detail?.error?.code === 'string' ? detail.error.code : '';
}

code.post('/code/step', async (c) => {
  const owner = userId(c);
  if (!env.GROQ_API_KEY) return c.json({ error: 'Jarvis Code isn’t set up on this server yet.' }, 503);
  if (!stepLimit.allow(owner)) return c.json({ error: 'Jarvis Code is going very fast. Waiting a moment.', retryAfter: 10 }, 429);
  const request = await readJson(c, codeStepRequest);
  if (request instanceof Response) return request;
  if (!running.tryStart(owner)) return c.json({ error: 'Jarvis Code is already working on a step.' }, 409);

  try {
    const blocked = await overBudgetUncounted(c, owner);
    if (blocked) return blocked;

    const system = agentPrompt(request.project, request.mode);
    // stop asking the provider as soon as the app goes away (the Stop button), so nothing more is spent
    const upstreamAbort = new AbortController();
    c.req.raw.signal.addEventListener('abort', () => upstreamAbort.abort(), { once: true });

    let wait = 0;
    let unreachable = false;
    for (const model of CODE_MODELS) {
      let response: Response;
      try {
        response = await askCodeModel(model, request, system, upstreamAbort.signal);
      } catch (error) {
        if (upstreamAbort.signal.aborted) return c.json({ error: 'Stopped.' }, 400); // the app has gone; nobody reads this
        // a dropped connection to the provider: log why, and let the next model try
        const cause = error instanceof Error ? ((error.cause as { code?: unknown } | undefined)?.code ?? error.message) : String(error);
        console.warn(`[code] ${model} could not be reached: ${String(cause).slice(0, 120)}`);
        unreachable = true;
        continue;
      }
      // this model's free allowance for the minute is used up: the next model has its own
      if (response.status === 429) {
        wait = wait ? Math.min(wait, retryAfterSeconds(response)) : retryAfterSeconds(response);
        continue;
      }
      if (response.status === 413) {
        return c.json({ error: 'This step is too big for the free AI plan. Try a smaller task, or start a new one.' }, 413);
      }
      if (!response.ok) {
        const reason = await providerError(model, response);
        // a model that wrote a broken tool call, or a model that's down: the next one may do better
        if (reason === 'tool_use_failed' || response.status >= 500) continue;
        return c.json({ error: 'The AI service turned this step down. Try rewording the task.' }, 502);
      }

      const data = (await response.json().catch(() => null)) as { usage?: { total_tokens?: unknown } } | null;
      const tokens = data?.usage?.total_tokens;
      // counted only now that a model has answered (see dailyLimitReached), toward both limits
      await countExtraAiRequest(owner);
      await addUsage(owner, typeof tokens === 'number' ? tokens : 3_000);
      const step = readCodeStep(data);
      if (!step) return c.json({ error: 'The free model gave an empty answer. Try again.' }, 502);
      return c.json({ message: step, model });
    }

    if (wait) {
      return c.json({ error: 'The free AI plan’s limit for this minute is used up.', retryAfter: wait }, 429);
    }
    if (unreachable) return c.json({ error: 'Jarvis couldn’t reach the AI service. Try again in a moment.' }, 502);
    return c.json({ error: 'The free AI models aren’t answering right now. Try again in a minute.' }, 502);
  } finally {
    running.finish(owner);
  }
});
