import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';

export type SavedReply = {
  id: string;
  /** "<conversation id>:<message position>" — one save per reply. */
  sourceKey: string;
  conversationId: string | null;
  conversationTitle: string;
  content: string;
  createdAt: string;
  /** False until it has been saved to Supabase. */
  synced: boolean;
};

export type SavedRepliesState = { replies: SavedReply[]; pendingRemovals: string[] };

export const MAX_SAVED_REPLY_LENGTH = 40000;

type RemoteSavedReply = {
  id: string;
  source_key: string;
  conversation_id: string | null;
  conversation_title: string;
  content: string;
  created_at: string;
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

export async function fetchRemoteSavedReplies(): Promise<SavedReply[]> {
  const { data, error } = await supabase
    .from('saved_replies')
    .select('id, source_key, conversation_id, conversation_title, content, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as RemoteSavedReply[]).map((row) => ({
    id: row.id,
    sourceKey: row.source_key,
    conversationId: row.conversation_id,
    conversationTitle: row.conversation_title,
    content: row.content,
    createdAt: row.created_at,
    synced: true,
  }));
}

export async function pushSavedReply(reply: SavedReply) {
  const { error } = await supabase.from('saved_replies').upsert(
    {
      id: reply.id,
      source_key: reply.sourceKey,
      conversation_id: reply.conversationId,
      conversation_title: reply.conversationTitle,
      content: reply.content,
      created_at: reply.createdAt,
    },
    // Saving the same reply twice (e.g. from two phones) keeps the first copy.
    { onConflict: 'user_id,source_key', ignoreDuplicates: true },
  );
  if (error) throw error;
}

export async function deleteRemoteSavedReply(sourceKey: string) {
  const { error } = await supabase.from('saved_replies').delete().eq('source_key', sourceKey);
  if (error) throw error;
}

/** Account copy plus anything saved here that hasn't uploaded, minus pending unsaves. */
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
