import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ChatAttachment, ChatTurn } from '@/lib/jarvis-chat';
import { supabase } from '@/lib/supabase';

export type StoredConversation = {
  id: string;
  title: string;
  messages: ChatTurn[];
  createdAt: string;
  updatedAt: string;
  /** The project this chat belongs to, if any. */
  projectId?: string | null;
  /** False until the latest version has been saved to Supabase. */
  synced: boolean;
};

type AttachmentSummary = { kind: ChatAttachment['kind']; name: string; mimeType: string };

type RemoteConversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  project_id?: string | null;
  chat_messages: {
    position: number;
    role: ChatTurn['role'];
    content: string;
    attachments: AttachmentSummary[] | null;
  }[] | null;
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

const MESSAGE_FIELDS = 'chat_messages(position, role, content, attachments)';

export async function fetchRemoteHistory(): Promise<StoredConversation[]> {
  const load = (fields: string) =>
    supabase.from('chat_conversations').select(fields).order('updated_at', { ascending: false });
  let { data, error } = await load(`id, title, created_at, updated_at, project_id, ${MESSAGE_FIELDS}`);
  // Before the projects migration runs there is no project_id column; load chats without it.
  if (error?.code === '42703') {
    ({ data, error } = await load(`id, title, created_at, updated_at, ${MESSAGE_FIELDS}`));
  }
  if (error) throw error;

  return ((data ?? []) as unknown as RemoteConversation[]).map((row) => ({
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    projectId: row.project_id ?? null,
    synced: true,
    messages: [...(row.chat_messages ?? [])]
      .sort((first, second) => first.position - second.position)
      .map((message) =>
        message.attachments?.length
          ? { role: message.role, content: message.content, attachments: message.attachments.map(fromSummary) }
          : { role: message.role, content: message.content },
      ),
  }));
}

export async function pushConversation(conversation: StoredConversation) {
  const { error: conversationError } = await supabase.from('chat_conversations').upsert({
    id: conversation.id,
    title: conversation.title,
    created_at: conversation.createdAt,
    updated_at: conversation.updatedAt,
    // Sent only for project chats, so plain chats still sync before the projects migration.
    ...(conversation.projectId ? { project_id: conversation.projectId } : {}),
  });
  if (conversationError) throw conversationError;
  if (conversation.messages.length === 0) return;

  const { error: messagesError } = await supabase.from('chat_messages').upsert(
    conversation.messages.map((turn, position) => ({
      conversation_id: conversation.id,
      position,
      role: turn.role,
      content: turn.content,
      attachments: turn.attachments?.length
        ? turn.attachments.map(({ kind, name, mimeType }) => ({ kind, name, mimeType }))
        : null,
    })),
    { onConflict: 'conversation_id,position' },
  );
  if (messagesError) throw messagesError;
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
  const { error } = await supabase.from('chat_conversations').delete().eq('id', id);
  if (error) throw error;
}
