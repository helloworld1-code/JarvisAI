/**
 * A simple per-user request limit (sliding window, kept in memory). The API runs as one process; if it ever runs as
 * several, move this to a shared store such as Postgres or Redis.
 */
export function createLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  // drop people who went quiet, so the map doesn't grow forever
  setInterval(() => {
    const now = Date.now();
    for (const [key, times] of hits) if (times.every((time) => now - time >= windowMs)) hits.delete(key);
  }, windowMs).unref();

  return {
    /** true if this request may go ahead (and counts it) */
    allow(key: string) {
      const now = Date.now();
      const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      return true;
    },
  };
}

/** How many of something one user may have running at once (e.g. streaming replies) */
export function createConcurrencyLimit(max: number) {
  const running = new Map<string, number>();
  return {
    tryStart(key: string) {
      const count = running.get(key) ?? 0;
      if (count >= max) return false;
      running.set(key, count + 1);
      return true;
    },
    finish(key: string) {
      const count = (running.get(key) ?? 1) - 1;
      if (count <= 0) running.delete(key);
      else running.set(key, count);
    },
  };
}
