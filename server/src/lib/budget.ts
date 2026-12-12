import type { Context } from 'hono';

import type { SignedIn } from './session.js';
import { dailyLimitMessage, dailyLimitReached, readUsage, takeAiRequest, type Usage } from './usage.js';

/** The weekly limit first (it lasts longer, so its message is the one that matters), then the 5-hour one */
function usageLimit(c: Context<SignedIn>, usage: Usage) {
  if (usage.week.used >= usage.week.cap) {
    return c.json({ error: 'You’ve used your Jarvis limit for this week.', limit: true, weekly: true, resetsAt: usage.week.resetsAt }, 429);
  }
  if (usage.used >= usage.cap) {
    return c.json({ error: 'You’ve used your Jarvis limit for these 5 hours.', limit: true, resetsAt: usage.resetsAt }, 429);
  }
  return null;
}

/**
 * The limits chat and voice requests go through: the weekly and 5-hour usage caps first, then the daily
 * limits for this person and for everyone together. Answers with a 429 response when a limit is reached, or null
 * when the request may go ahead (and is then counted).
 */
export async function overBudget(c: Context<SignedIn>, owner: string) {
  const usage = await readUsage(owner);
  const limited = usageLimit(c, usage);
  if (limited) return limited;
  // the daily limits: checked last, so a refused request isn't counted
  const daily = await takeAiRequest(owner);
  return daily ? c.json({ error: dailyLimitMessage(daily), daily }, 429) : null;
}

/** The same limits, checked without counting: Jarvis Code counts a step only once a model has answered it */
export async function overBudgetUncounted(c: Context<SignedIn>, owner: string) {
  const usage = await readUsage(owner);
  const limited = usageLimit(c, usage);
  if (limited) return limited;
  const daily = await dailyLimitReached(owner);
  return daily ? c.json({ error: dailyLimitMessage(daily), daily }, 429) : null;
}
