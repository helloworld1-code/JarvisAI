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
};

async function getFunctionErrorMessage(error: Error) {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (typeof body?.error === 'string') return body.error;
    } catch {
      // Fall back to the Supabase error message below.
    }
  }

  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return 'Jarvis could not reach its AI service. Check your connection and try again.';
  }
  return error.message;
}

export async function requestJarvisReply(messages: ChatTurn[]) {
  const { data, error } = await supabase.functions.invoke<ChatFunctionResponse>('jarvis-chat', {
    body: {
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
  return data.reply.trim();
}
