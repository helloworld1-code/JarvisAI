import { Platform } from 'react-native';

import { API_URL } from '@/lib/api-url';
import { authClient } from '@/lib/auth-client';
import { formatResetDay, formatResetTime } from '@/lib/usage-format';
import { isWaking, waitToWake, wakeUp } from '@/lib/waking';

/** A failed request to JarvisAI's server, with a message that can be shown as it is */
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

/** Your session for a request: the browser sends its own cookie; phones send the one kept in secure storage */
export async function sessionHeaders(): Promise<Record<string, string>> {
  if (Platform.OS === 'web') return {};
  const cookie = await authClient.getCookie();
  return cookie ? { cookie } : {};
}

/** The message for an error answer, saying when the 5-hour or weekly limit resets if that's the reason */
export function errorMessage(body: unknown, status: number) {
  const { error, limit, resetsAt, weekly } = (body ?? {}) as { error?: unknown; limit?: unknown; resetsAt?: unknown; weekly?: unknown };
  if (limit === true && weekly === true) {
    return typeof resetsAt === 'string'
      ? `You’ve used your Jarvis limit for this week. It resets ${formatResetDay(new Date(resetsAt))}.`
      : 'You’ve used your Jarvis limit for this week. Try again later.';
  }
  if (limit === true) {
    return typeof resetsAt === 'string'
      ? `You’ve used your Jarvis limit for these 5 hours. It resets at ${formatResetTime(new Date(resetsAt))}.`
      : 'You’ve used your Jarvis limit for these 5 hours. Try again later.';
  }
  if (typeof error === 'string') return error;
  if (status === 401) return 'Your session has ended. Sign in again to continue.';
  if (status === 429) return 'Jarvis is getting too many requests right now. Wait a minute, then try again.';
  return `Jarvis’s server returned an error (HTTP ${status}). Please try again.`;
}

type ApiInit = Omit<RequestInit, 'body'> & {
  json?: unknown;
  body?: BodyInit;
  /** Whose data this is about: the server refuses the request (409) if someone else has signed in here by then */
  owner?: string;
};

/**
 * A request to JarvisAI's server with your session; throws ApiError with a readable message when it fails. While the
 * server is waking up, it waits and tries again.
 */
export async function apiFetch(path: string, init: ApiInit = {}): Promise<Response> {
  const { json, owner, headers, ...rest } = init;
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${API_URL}${path}`, {
        ...rest,
        // the web sends the session cookie; phones attach it themselves above
        credentials: Platform.OS === 'web' ? 'include' : 'omit',
        headers: {
          ...(await sessionHeaders()),
          ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(owner !== undefined ? { 'x-jarvis-user': owner } : {}),
          ...(headers as Record<string, string> | undefined),
        },
        body: json !== undefined ? JSON.stringify(json) : init.body,
      });
    } catch {
      throw new ApiError('Jarvis could not reach its server. Check your connection and try again.', 0, null);
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (isWaking(response.status, body) && attempt < wakeUp.tries) {
        await waitToWake(init.signal);
        if (!init.signal?.aborted) continue;
      }
      throw new ApiError(errorMessage(body, response.status), response.status, body);
    }
    return response;
  }
}

/** Like apiFetch, returning the JSON answer (null for an empty one) */
export async function apiJson<T>(path: string, init: ApiInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  if (response.status === 204) return null as T;
  return (await response.json()) as T;
}
