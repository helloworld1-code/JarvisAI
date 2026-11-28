import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

export type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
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
