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
