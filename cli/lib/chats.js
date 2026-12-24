// Saving the terminal's chats to your account, so they're also in the app's chat list (Chat or Code)
import { randomUUID } from 'node:crypto';

export const newChat = (mode) => ({ id: randomUUID(), createdAt: new Date().toISOString(), mode, turns: [], named: false });

/** What a chat is called: the start of your first message */
function titleOf(turns) {
  const first = turns.find((turn) => turn.role === 'user')?.content.replace(/\s+/g, ' ').trim() || 'Terminal chat';
  return first.length > 60 ? `${first.slice(0, 60)}…` : first;
}

/**
 * Saves a chat; `put` sends it to the server. Its name goes along only the first time: later saves leave the name and
 * project alone, as you may have changed them in the app.
 */
export async function saveChat(put, chat) {
  if (!chat.turns.length) return true;
  const send = () =>
    put(`/api/conversations/${chat.id}`, {
      ...(chat.named ? {} : { title: titleOf(chat.turns), projectId: null }),
      createdAt: chat.createdAt,
      updatedAt: new Date().toISOString(),
      mode: chat.mode,
      messages: chat.turns.map((turn) => ({
        role: turn.role,
        content: turn.content,
        ...(turn.attachments?.length ? { attachments: turn.attachments.map(({ kind, name, mimeType }) => ({ kind, name, mimeType })) } : {}),
      })),
    });
  let { status } = await send();
  if (status === 404 && chat.named) {
    // it was deleted in the app, and goes on here: a chat again
    chat.named = false;
    ({ status } = await send());
  }
  const saved = status >= 200 && status < 300;
  if (saved) chat.named = true;
  return saved;
}
