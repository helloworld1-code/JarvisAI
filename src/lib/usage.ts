import { apiJson } from '@/lib/api';

export { formatResetDay, formatResetTime, formatTimeLeft } from '@/lib/usage-format';

/**
 * Your Jarvis usage: tokens used, the cap, and when it resets (null when nothing is running, so the whole budget is
 * free), for the current 5-hour window and for the rolling week (null if the server doesn't report one yet).
 */
export type UsageWindow = { used: number; cap: number; resetsAt: Date | null };
export type Usage = UsageWindow & { week: UsageWindow | null };

type RawWindow = { used?: unknown; cap?: unknown; resetsAt?: unknown };

function parseWindow(raw: RawWindow | undefined): UsageWindow | null {
  if (!raw || typeof raw.used !== 'number' || typeof raw.cap !== 'number') return null;
  return { used: raw.used, cap: raw.cap, resetsAt: typeof raw.resetsAt === 'string' ? new Date(raw.resetsAt) : null };
}

export async function fetchUsage(): Promise<Usage | null> {
  try {
    const usage = await apiJson<RawWindow & { week?: RawWindow }>('/api/usage');
    const window = parseWindow(usage);
    if (!window) return null;
    return { ...window, week: parseWindow(usage.week) };
  } catch {
    return null;
  }
}

/** The share of a budget still free, 0–1 */
export const leftOf = (window: UsageWindow) => Math.max(0, 1 - window.used / window.cap);
