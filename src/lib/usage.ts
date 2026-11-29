import { apiJson } from '@/lib/api';

export { formatResetTime, formatTimeLeft } from '@/lib/usage-format';

/**
 * Your Jarvis usage in the current 5-hour window: tokens used, the cap, and when the window resets (null when no
 * window is running, so the whole budget is free).
 */
export type Usage = { used: number; cap: number; resetsAt: Date | null };

export async function fetchUsage(): Promise<Usage | null> {
  try {
    const usage = await apiJson<{ used?: unknown; cap?: unknown; resetsAt?: unknown }>('/api/usage');
    if (typeof usage.used !== 'number' || typeof usage.cap !== 'number') return null;
    return { used: usage.used, cap: usage.cap, resetsAt: typeof usage.resetsAt === 'string' ? new Date(usage.resetsAt) : null };
  } catch {
    return null;
  }
}
