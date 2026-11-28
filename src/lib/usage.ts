import { supabase } from '@/lib/supabase';

/**
 * Your Jarvis usage in the current 5-hour window (see the usage_windows migration): tokens used, the cap, and when
 * the window resets (null when no window is running, so the whole budget is free).
 */
export type Usage = { used: number; cap: number; resetsAt: Date | null };

export async function fetchUsage(): Promise<Usage | null> {
  const { data, error } = await supabase.rpc('jarvis_my_usage');
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as { used?: number; cap?: number; resets_at?: string | null } | undefined;
  if (!row || typeof row.used !== 'number' || typeof row.cap !== 'number') return null;
  return { used: row.used, cap: row.cap, resetsAt: row.resets_at ? new Date(row.resets_at) : null };
}

/** "3:45 PM" in your own time format */
export function formatResetTime(date: Date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** "2h 14m" / "38m" until the window resets */
export function formatTimeLeft(date: Date, now = Date.now()) {
  const minutes = Math.max(1, Math.ceil((date.getTime() - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
