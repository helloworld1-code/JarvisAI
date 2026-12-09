import { fetch as streamingFetch } from 'expo/fetch';
import { Platform } from 'react-native';

import { apiJson, errorMessage, sessionHeaders } from '@/lib/api';
import { API_URL } from '@/lib/api-url';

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

/** What the chat endpoint receives: the messages (photos and text files included) and the chosen options */
function chatBody(messages: ChatTurn[], options: { instructions?: string; model?: string; mode?: 'chat' | 'code' }, stream: boolean) {
  const instructions = options.instructions?.trim();
  return {
    ...(stream ? { stream: true } : {}),
    ...(instructions ? { instructions } : {}),
    ...(options.model ? { model: options.model } : {}),
    // Jarvis Code answers with programming instructions
    ...(options.mode === 'code' ? { mode: 'code' } : {}),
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
  };
}

export async function requestJarvisReply(
  messages: ChatTurn[],
  options: { instructions?: string; model?: string; mode?: 'chat' | 'code' } = {},
): Promise<JarvisReply> {
  const data = await apiJson<ChatFunctionResponse>('/api/chat', { method: 'POST', json: chatBody(messages, options, false) });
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
  options: { instructions?: string; model?: string; mode?: 'chat' | 'code'; signal?: AbortSignal },
  onProgress: (progress: ReplyProgress) => void,
): Promise<JarvisReply & { thinking: string }> {
  let response: Awaited<ReturnType<typeof streamingFetch>>;
  try {
    response = await streamingFetch(`${API_URL}/api/chat`, {
      method: 'POST',
      signal: options.signal,
      // the web sends the session cookie; phones attach the one kept in secure storage
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
      headers: { ...(await sessionHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify(chatBody(messages, options, true)),
    });
  } catch {
    if (options.signal?.aborted) throw new ReplyStoppedError({ thinking: '', answer: '' });
    throw new Error('Jarvis could not reach its AI service. Check your connection and try again.');
  }

  // errors before the stream starts come back as ordinary JSON
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    throw new Error(errorMessage(body, response.status));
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
