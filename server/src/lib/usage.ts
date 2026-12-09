import { env } from '../env.js';
import { prisma } from './prisma.js';

/**
 * The 5-hour token budget (same rules as before): a window starts with the first reply after the last window ended
 * and resets in full 5 hours later. Chat counts the tokens a reply used; voice counts 50 per second of audio.
 */
const WINDOW_MS = 5 * 60 * 60 * 1000;

export type Usage = { used: number; cap: number; resetsAt: string | null };

export async function readUsage(userId: string): Promise<Usage> {
  const row = await prisma.usageWindow.findUnique({ where: { userId } });
  const endsAt = row ? row.startedAt.getTime() + WINDOW_MS : 0;
  const running = row !== null && endsAt > Date.now();
  return { used: running ? row.tokens : 0, cap: env.USAGE_CAP, resetsAt: running ? new Date(endsAt).toISOString() : null };
}

/** Adds what a reply used, in one atomic statement so replies finishing together can't lose each other's counts */
export async function addUsage(userId: string, tokens: number) {
  const amount = Math.max(1, Math.round(tokens));
  await prisma.$executeRaw`
    insert into usage_windows (user_id, started_at, tokens) values (${userId}, now(), ${amount})
    on conflict (user_id) do update set
      started_at = case when usage_windows.started_at + interval '5 hours' <= now() then now() else usage_windows.started_at end,
      tokens = case when usage_windows.started_at + interval '5 hours' <= now() then excluded.tokens else usage_windows.tokens + excluded.tokens end`;
}

export type DailyLimit = 'user' | 'everyone';

function hoursUntilMidnightUtc() {
  const now = new Date();
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((midnight - now.getTime()) / 3_600_000));
}

/** What the app is told when a daily AI limit is reached */
export function dailyLimitMessage(limit: DailyLimit) {
  const hours = hoursUntilMidnightUtc();
  const when = `It resets in about ${hours} hour${hours === 1 ? '' : 's'}.`;
  return limit === 'user'
    ? `You’ve used today’s Jarvis messages. ${when}`
    : `Jarvis has reached today’s limit for everyone on its free AI plan. ${when}`;
}

/**
 * Counts one AI request for today (UTC), unless this person or everyone together has reached the daily limit; then
 * nothing is counted and the limit reached is returned. Requests arriving at the same moment can go a request or two
 * over, which is harmless.
 */
export async function takeAiRequest(userId: string): Promise<DailyLimit | null> {
  const taken = await prisma.$queryRaw<{ requests: number }[]>`
    with today as (select (now() at time zone 'utc')::date as day),
    totals as (
      select
        coalesce(sum(requests), 0) as everyone,
        coalesce(sum(requests) filter (where user_id = ${userId}), 0) as mine
      from ai_daily_requests where day = (select day from today)
    )
    insert into ai_daily_requests (day, user_id, requests)
    select (select day from today), ${userId}, 1 from totals
    where totals.mine < ${env.AI_USER_DAILY_LIMIT} and totals.everyone < ${env.AI_DAILY_LIMIT}
    on conflict (day, user_id) do update set requests = ai_daily_requests.requests + 1
    returning requests`;
  if (taken.length) return null;
  const mine = await prisma.$queryRaw<{ requests: number }[]>`
    select requests from ai_daily_requests where day = (now() at time zone 'utc')::date and user_id = ${userId}`;
  return (mine[0]?.requests ?? 0) >= env.AI_USER_DAILY_LIMIT ? 'user' : 'everyone';
}

/**
 * Whether a daily limit is already reached, without counting anything. Jarvis Code checks this before a step and
 * counts the step (countExtraAiRequest) only once a model has answered, so waiting out the free plan's per-minute
 * limit doesn't use up your daily requests.
 */
export async function dailyLimitReached(userId: string): Promise<DailyLimit | null> {
  const [row] = await prisma.$queryRaw<{ everyone: number; mine: number }[]>`
    select
      coalesce(sum(requests), 0)::int as everyone,
      coalesce(sum(requests) filter (where user_id = ${userId}), 0)::int as mine
    from ai_daily_requests where day = (now() at time zone 'utc')::date`;
  if ((row?.mine ?? 0) >= env.AI_USER_DAILY_LIMIT) return 'user';
  if ((row?.everyone ?? 0) >= env.AI_DAILY_LIMIT) return 'everyone';
  return null;
}

/** Counts an extra AI request (a fallback to another model) without blocking it: the reply is already under way */
export async function countExtraAiRequest(userId: string) {
  await prisma.$executeRaw`
    insert into ai_daily_requests (day, user_id, requests) values ((now() at time zone 'utc')::date, ${userId}, 1)
    on conflict (day, user_id) do update set requests = ai_daily_requests.requests + 1`;
}
