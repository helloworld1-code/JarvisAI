import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ChatAttachment, ChatTurn } from '@/lib/jarvis-chat';
import { apiFetch, apiJson } from '@/lib/api';

/** "chat" for Jarvis, "code" for Jarvis Code */
export type Workspace = 'chat' | 'code';

export type StoredConversation = {
  id: string;
  title: string;
  /** Which workspace the chat belongs to; chats saved before Jarvis Code have none and are normal chats. */
  mode?: Workspace;
  messages: ChatTurn[];
  createdAt: string;
  updatedAt: string;
  /** The project this chat belongs to, if any. */
  projectId?: string | null;
  /** False until the latest version has been saved to your account. */
  synced: boolean;
};

type AttachmentSummary = { kind: ChatAttachment['kind']; name: string; mimeType: string };

type RemoteConversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  projectId: string | null;
  mode?: Workspace;
  messages: { role: ChatTurn['role']; content: string; attachments?: AttachmentSummary[] }[];
};

const storageKey = (userId: string) => `jarvis.chatHistory.v1.${userId}`;

export function createConversationId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = (Math.random() * 16) | 0;
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

// Image data and file text are too large to keep; history keeps what is needed to show them.
function toStorableAttachment(attachment: ChatAttachment): ChatAttachment {
  return attachment.kind === 'image'
    ? { kind: 'image', name: attachment.name, mimeType: attachment.mimeType, uri: attachment.uri, base64: '' }
    : { kind: 'text', name: attachment.name, mimeType: attachment.mimeType, text: '' };
}

export function toStorableMessages(messages: ChatTurn[]): ChatTurn[] {
  return messages.map((turn) =>
    turn.attachments?.length
      ? { role: turn.role, content: turn.content, attachments: turn.attachments.map(toStorableAttachment) }
      : { role: turn.role, content: turn.content },
  );
}

function fromSummary(summary: AttachmentSummary): ChatAttachment {
  return summary.kind === 'image'
    ? { kind: 'image', name: summary.name, mimeType: 'image/jpeg', uri: '', base64: '' }
    : { kind: 'text', name: summary.name, mimeType: summary.mimeType, text: '' };
}

export function sortConversations(conversations: StoredConversation[]) {
  return [...conversations].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

export async function readLocalHistory(userId: string): Promise<StoredConversation[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { conversations?: StoredConversation[] };
    return Array.isArray(parsed.conversations) ? sortConversations(parsed.conversations) : [];
  } catch {
    return [];
  }
}

export async function writeLocalHistory(userId: string, conversations: StoredConversation[]) {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify({ conversations }));
}

export async function fetchRemoteHistory(): Promise<StoredConversation[]> {
  const rows = await apiJson<RemoteConversation[]>('/api/conversations');
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    projectId: row.projectId ?? null,
    mode: row.mode === 'code' ? 'code' : 'chat',
    synced: true,
    messages: row.messages.map((message) =>
      message.attachments?.length
        ? { role: message.role, content: message.content, attachments: message.attachments.map(fromSummary) }
        : { role: message.role, content: message.content },
    ),
  }));
}

/** Saves the whole chat to your account (its details and every message, replacing the previous copy) */
export async function pushConversation(conversation: StoredConversation) {
  await apiFetch(`/api/conversations/${conversation.id}`, {
    method: 'PUT',
    json: {
      title: conversation.title.trim() || 'New conversation',
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      projectId: conversation.projectId ?? null,
      mode: conversation.mode ?? 'chat',
      messages: conversation.messages.map((turn) => ({
        role: turn.role,
        content: turn.content,
        ...(turn.attachments?.length
          ? { attachments: turn.attachments.map(({ kind, name, mimeType }) => ({ kind, name, mimeType })) }
          : {}),
      })),
    },
  });
}

/**
 * Combines both copies; whichever side changed most recently wins for each chat. Chats you deleted are left out, and
 * so is a chat that was already uploaded but is no longer in the account (deleted on another device). Chats saved
 * in the last minute are kept, in case they were uploaded just after the account was read.
 */
export function mergeHistories(
  local: StoredConversation[],
  remote: StoredConversation[],
  deleted: ReadonlySet<string> = new Set(),
  fetchedAt = Date.now(),
) {
  const merged = new Map<string, StoredConversation>();
  for (const conversation of remote) {
    if (!deleted.has(conversation.id)) merged.set(conversation.id, conversation);
  }
  for (const conversation of local) {
    if (deleted.has(conversation.id)) continue;
    const remoteCopy = merged.get(conversation.id);
    if (!remoteCopy && conversation.synced && Date.parse(conversation.updatedAt) < fetchedAt - 60_000) continue;
    // On a tie keep the device copy: it still has local image previews.
    if (!remoteCopy || conversation.updatedAt >= remoteCopy.updatedAt) merged.set(conversation.id, conversation);
  }
  return sortConversations([...merged.values()]);
}

// Chats you deleted while Jarvis could not reach your account are remembered here and deleted there later.
const deletedKey = (userId: string) => `jarvis.chatHistory.deleted.v1.${userId}`;

export async function readDeletedIds(userId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(deletedKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export async function writeDeletedIds(userId: string, ids: string[]) {
  await AsyncStorage.setItem(deletedKey(userId), JSON.stringify(ids));
}

/** Deletes a chat and its messages from the account */
export async function deleteRemoteConversation(id: string) {
  await apiFetch(`/api/conversations/${id}`, { method: 'DELETE' });
}
