/**
 * JarvisAI's server sleeps when nobody has visited for 15 minutes, and takes up to a minute to start. The website answers
 * for it meanwhile (src/lib/server/forward-to-api.ts): a 503, which says `waking` when the request can be sent again.
 */
export const wakeUp = { tries: 20, waitMs: 3_000 };

/** The website's answer while the server starts */
export const WAKING_ANSWER = { error: 'Jarvis’s server is waking up. Try again in a moment.', waking: true };

export const isWaking = (status: number, body: unknown) => status === 503 && (body as { waking?: unknown } | null)?.waking === true;

/** A moment before the next try; ends early when `signal` is aborted */
export function waitToWake(signal?: AbortSignal | null) {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, wakeUp.waitMs);
    signal?.addEventListener('abort', done);
  });
}
