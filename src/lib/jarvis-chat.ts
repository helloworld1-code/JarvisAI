import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import { fetch as streamingFetch } from 'expo/fetch';

import { supabase } from '@/lib/supabase';
import { formatResetTime } from '@/lib/usage';

export type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
  /** what the model thought before answering, and for how long (shown above the reply; not saved to history) */
  thinking?: string;
  thoughtMs?: number;
};

export type ChatAttachment =
  | { kind: 'image'; name: string; mimeType: 'image/jpeg'; uri: string; base64: string }
  | { kind: 'text'; name: string; mimeType: string; text: string };

type ChatFunctionResponse = {
  reply?: unknown;
  error?: unknown;
  model?: unknown;
  fellBack?: unknown;
  fallbackReason?: unknown;
};

/** A reply and the free model that wrote it (`fellBack`: the chosen model was unavailable, so Auto answered) */
export type JarvisReply = { reply: string; model: string | null; fellBack: boolean; fallbackReason: string | null };

export async function getFunctionErrorMessage(error: Error) {
  if (error instanceof FunctionsHttpError) {
    const status = (error.context as Response | undefined)?.status;
    let detail: string | null = null;
    try {
      const body = await error.context.json();
      // Jarvis functions send `error`; the Supabase gateway sends `message` or `msg`.
      const candidate = body?.error ?? body?.message ?? body?.msg;
      if (typeof candidate === 'string') detail = candidate;
      // the 5-hour usage limit: say when it resets
      if (body?.limit === true && detail) {
        detail = typeof body.resetsAt === 'string'
          ? `${detail} It resets at ${formatResetTime(new Date(body.resetsAt))}.`
          : `${detail} Try again later.`;
      }
    } catch {
      // Not JSON: fall back to the status below.
    }
    if (status === 404) {
      return 'This Jarvis feature is not deployed yet. Deploy its Supabase Edge Function and try again.';
    }
    if (detail) return detail;
    if (status) return `Jarvis's server returned an error (HTTP ${status}). Please try again.`;
  }

  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return 'Jarvis could not reach its AI service. Check your connection and try again.';
  }
  return error.message;
}

export async function requestJarvisReply(
  messages: ChatTurn[],
  options: { instructions?: string; model?: string } = {},
): Promise<JarvisReply> {
  const instructions = options.instructions?.trim();
  const { data, error } = await supabase.functions.invoke<ChatFunctionResponse>('jarvis-chat', {
    body: {
      ...(instructions ? { instructions } : {}),
      ...(options.model ? { model: options.model } : {}),
      messages: messages.map((turn) => ({
        role: turn.role,
        content: turn.content,
        ...(turn.attachments?.length
          ? {
              attachments: turn.attachments.map((attachment) =>
                attachment.kind === 'image'
                  ? {
                      kind: attachment.kind,
                      name: attachment.name,
                      mimeType: attachment.mimeType,
                      base64: attachment.base64,
                    }
                  : {
                      kind: attachment.kind,
                      name: attachment.name,
                      mimeType: attachment.mimeType,
                      text: attachment.text,
                    },
              ),
            }
          : {}),
      })),
    },
  });

  if (error) {
    throw new Error(await getFunctionErrorMessage(error));
  }
  if (typeof data?.error === 'string') {
    throw new Error(data.error);
  }
  if (typeof data?.reply !== 'string' || !data.reply.trim()) {
    throw new Error('Jarvis did not receive a text response. Please try again.');
  }
  return {
    reply: data.reply.trim(),
    model: typeof data.model === 'string' ? data.model : null,
    fellBack: data.fellBack === true,
    fallbackReason: typeof data.fallbackReason === 'string' ? data.fallbackReason : null,
  };
}

/** What a streamed reply has so far: the model's thinking and the answer written up to now */
export type ReplyProgress = { thinking: string; answer: string };

/** Thrown when you stop a reply; carries what was thought and written before you stopped it */
export class ReplyStoppedError extends Error {
  constructor(readonly partial: ReplyProgress) {
    super('Stopped');
    this.name = 'ReplyStoppedError';
  }
}

/**
 * Like requestJarvisReply, but the chat function sends the model's thinking and answer as they are written;
 * `onProgress` gets the text so far (at most about ten times a second). Resolves with the finished reply and the
 * whole thinking.
 */
export async function streamJarvisReply(
  messages: ChatTurn[],
  options: { instructions?: string; model?: string; signal?: AbortSignal },
  onProgress: (progress: ReplyProgress) => void,
): Promise<JarvisReply & { thinking: string }> {
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  if (!token) throw new Error('Your session has ended. Sign in again to keep chatting.');
  const instructions = options.instructions?.trim();

  let response: Awaited<ReturnType<typeof streamingFetch>>;
  try {
    response = await streamingFetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/jarvis-chat`, {
      method: 'POST',
      signal: options.signal,
      headers: {
        apikey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        stream: true,
        ...(instructions ? { instructions } : {}),
        ...(options.model ? { model: options.model } : {}),
        messages: messages.map((turn) => ({
          role: turn.role,
          content: turn.content,
          ...(turn.attachments?.length
            ? {
                attachments: turn.attachments.map((attachment) =>
                  attachment.kind === 'image'
                    ? { kind: attachment.kind, name: attachment.name, mimeType: attachment.mimeType, base64: attachment.base64 }
                    : { kind: attachment.kind, name: attachment.name, mimeType: attachment.mimeType, text: attachment.text },
                ),
              }
            : {}),
        })),
      }),
    });
  } catch {
    if (options.signal?.aborted) throw new ReplyStoppedError({ thinking: '', answer: '' });
    throw new Error('Jarvis could not reach its AI service. Check your connection and try again.');
  }

  // errors before the stream starts come back as ordinary JSON
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as { error?: unknown; message?: unknown; limit?: unknown; resetsAt?: unknown } | null;
    // the 5-hour usage limit: say when it resets
    if (body?.limit === true) {
      const resetsAt = typeof body.resetsAt === 'string' ? new Date(body.resetsAt) : null;
      throw new Error(
        resetsAt
          ? `You\u2019ve used your Jarvis limit for these 5 hours. It resets at ${formatResetTime(resetsAt)}.`
          : 'You\u2019ve used your Jarvis limit for these 5 hours. Try again later.',
      );
    }
    const detail = body?.error ?? body?.message;
    if (response.status === 404) throw new Error('This Jarvis feature is not deployed yet. Deploy its Supabase Edge Function and try again.');
    throw new Error(typeof detail === 'string' ? detail : `Jarvis's server returned an error (HTTP ${response.status}). Please try again.`);
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let thinking = '';
  let answer = '';
  let finished: { model: string | null; fellBack: boolean; fallbackReason: string | null } | null = null;
  let failure: string | null = null;
  let lastReport = 0;
  const report = (force = false) => {
    const now = Date.now();
    if (!force && now - lastReport < 100) return;
    lastReport = now;
    onProgress({ thinking, answer });
  };

  while (true) {
    let chunk: ReadableStreamReadResult<string>;
    try {
      chunk = await reader.read();
    } catch (error) {
      // stopping cancels the request; hand back what had arrived
      if (options.signal?.aborted) throw new ReplyStoppedError({ thinking: thinking.trim(), answer: answer.trim() });
      throw error instanceof Error ? error : new Error('The connection to Jarvis dropped. Please try again.');
    }
    const { done, value } = chunk;
    if (options.signal?.aborted) throw new ReplyStoppedError({ thinking: thinking.trim(), answer: answer.trim() });
    if (done) break;
    buffer += value;
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let event: { t?: string; v?: unknown; message?: unknown; model?: unknown; fellBack?: unknown; fallbackReason?: unknown };
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      if (event.t === 'r' && typeof event.v === 'string') thinking += event.v;
      else if (event.t === 'c' && typeof event.v === 'string') answer += event.v;
      else if (event.t === 'error') failure = typeof event.message === 'string' ? event.message : 'Jarvis could not finish this reply. Try again.';
      else if (event.t === 'done') {
        finished = {
          model: typeof event.model === 'string' ? event.model : null,
          fellBack: event.fellBack === true,
          fallbackReason: typeof event.fallbackReason === 'string' ? event.fallbackReason : null,
        };
      }
    }
    report();
  }
  report(true);

  if (failure) throw new Error(failure);
  if (!finished || !answer.trim()) throw new Error('Jarvis did not receive a text response. Please try again.');
  return { reply: answer.trim(), thinking: thinking.trim(), ...finished };
}
