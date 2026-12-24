import AsyncStorage from '@react-native-async-storage/async-storage';

import { apiFetch, apiJson } from '@/lib/api';

export type SavedReply = {
  id: string;
  /** "<conversation id>:<message position>" — one save per reply. */
  sourceKey: string;
  conversationId: string | null;
  conversationTitle: string;
  content: string;
  createdAt: string;
  /** False until it has been saved to your account. */
  synced: boolean;
};

export type SavedRepliesState = { replies: SavedReply[]; pendingRemovals: string[] };

export const MAX_SAVED_REPLY_LENGTH = 40000;

type RemoteSavedReply = {
  id: string;
  sourceKey: string;
  conversationId: string | null;
  conversationTitle: string;
  content: string;
  createdAt: string;
};

const storageKey = (userId: string) => `jarvis.savedReplies.v1.${userId}`;

export function replySourceKey(conversationId: string, position: number) {
  return `${conversationId}:${position}`;
}

export function sortReplies(replies: SavedReply[]) {
  return [...replies].sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}

export async function readLocalSavedReplies(userId: string): Promise<SavedRepliesState> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return { replies: [], pendingRemovals: [] };
    const parsed = JSON.parse(raw) as Partial<SavedRepliesState>;
    return {
      replies: Array.isArray(parsed.replies) ? sortReplies(parsed.replies) : [],
      pendingRemovals: Array.isArray(parsed.pendingRemovals) ? parsed.pendingRemovals : [],
    };
  } catch {
    return { replies: [], pendingRemovals: [] };
  }
}

export async function writeLocalSavedReplies(userId: string, state: SavedRepliesState) {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(state));
}

export async function fetchRemoteSavedReplies(owner: string): Promise<SavedReply[]> {
  const rows = await apiJson<RemoteSavedReply[]>('/api/saved-replies', { owner });
  return rows.map((row) => ({ ...row, synced: true }));
}

/** Saving the same reply twice (e.g. from two phones) keeps the first copy */
export async function pushSavedReply(reply: SavedReply, owner: string) {
  await apiFetch('/api/saved-replies', {
    method: 'POST',
    owner,
    json: {
      id: reply.id,
      sourceKey: reply.sourceKey,
      conversationId: reply.conversationId,
      conversationTitle: reply.conversationTitle,
      content: reply.content,
      createdAt: reply.createdAt,
    },
  });
}

export async function deleteRemoteSavedReply(sourceKey: string, owner: string) {
  await apiFetch(`/api/saved-replies/by-source/${encodeURIComponent(sourceKey)}`, { method: 'DELETE', owner });
}

export function mergeSavedReplies(local: SavedRepliesState, remote: SavedReply[]) {
  const removed = new Set(local.pendingRemovals);
  const merged = new Map<string, SavedReply>();
  for (const reply of remote) if (!removed.has(reply.sourceKey)) merged.set(reply.sourceKey, reply);
  for (const reply of local.replies) {
    if (!reply.synced && !removed.has(reply.sourceKey) && !merged.has(reply.sourceKey)) {
      merged.set(reply.sourceKey, reply);
    }
  }
  return sortReplies([...merged.values()]);
}
