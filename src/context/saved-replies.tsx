import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { createConversationId } from '@/lib/chat-history';
import {
  MAX_SAVED_REPLY_LENGTH,
  deleteRemoteSavedReply,
  fetchRemoteSavedReplies,
  mergeSavedReplies,
  pushSavedReply,
  readLocalSavedReplies,
  sortReplies,
  writeLocalSavedReplies,
  type SavedRepliesState,
  type SavedReply,
} from '@/lib/saved-replies';
import { supabase } from '@/lib/supabase';
import { devWarn } from '@/lib/dev-log';

type SaveReplyInput = { sourceKey: string; conversationId: string | null; conversationTitle: string; content: string };

type SavedRepliesContextValue = {
  replies: SavedReply[];
  isSaved: (sourceKey: string) => boolean;
  saveReply: (input: SaveReplyInput) => void;
  removeReply: (sourceKey: string) => void;
  refresh: () => Promise<void>;
};

const SavedRepliesContext = createContext<SavedRepliesContextValue | null>(null);

/**
 * The Library's saved replies, shared by every screen. Kept on the device for
 * instant, offline use and synced to the signed-in account in Supabase.
 */
export function SavedRepliesProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [replies, setReplies] = useState<SavedReply[]>([]);
  const stateRef = useRef<SavedRepliesState>({ replies: [], pendingRemovals: [] });
  const userIdRef = useRef<string | null>(null);
  const localWrite = useRef(Promise.resolve());
  const syncing = useRef(false);

  const apply = useCallback((next: SavedRepliesState) => {
    stateRef.current = next;
    setReplies(next.replies);
  }, []);

  const persistLocal = useCallback(() => {
    const owner = userIdRef.current;
    if (!owner) return;
    const snapshot = stateRef.current;
    localWrite.current = localWrite.current
      .then(() => writeLocalSavedReplies(owner, snapshot))
      .catch((error) => devWarn('Unable to save the Library on this device:', error));
  }, []);

  const uploadPending = useCallback(async () => {
    if (syncing.current || !userIdRef.current) return;
    syncing.current = true;
    try {
      // Repeats so saves or unsaves made while uploading are picked up too.
      for (;;) {
        const removals = [...stateRef.current.pendingRemovals];
        const unsynced = stateRef.current.replies.filter((item) => !item.synced);
        if (removals.length === 0 && unsynced.length === 0) break;
        for (const sourceKey of removals) {
          await deleteRemoteSavedReply(sourceKey);
          apply({ ...stateRef.current, pendingRemovals: stateRef.current.pendingRemovals.filter((key) => key !== sourceKey) });
          persistLocal();
        }
        for (const reply of unsynced) {
          if (!stateRef.current.replies.some((item) => item.sourceKey === reply.sourceKey)) continue;
          await pushSavedReply(reply);
          apply({
            ...stateRef.current,
            replies: stateRef.current.replies.map((item) => (item.sourceKey === reply.sourceKey ? { ...item, synced: true } : item)),
          });
          persistLocal();
        }
      }
    } catch (error) {
      devWarn('Library changes will upload when Jarvis can reach Supabase:', error);
    } finally {
      syncing.current = false;
    }
  }, [apply, persistLocal]);

  const refresh = useCallback(async () => {
    if (!userIdRef.current) return;
    const owner = userIdRef.current;
    try {
      const remote = await fetchRemoteSavedReplies();
      if (userIdRef.current !== owner) return;
      apply({ ...stateRef.current, replies: mergeSavedReplies(stateRef.current, remote) });
      persistLocal();
    } catch (error) {
      devWarn('Could not refresh the Library from Supabase:', error);
    }
    await uploadPending();
  }, [apply, persistLocal, uploadPending]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setUserId(data.session?.user.id ?? null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    userIdRef.current = userId;
    let cancelled = false;
    void (async () => {
      const local = userId ? await readLocalSavedReplies(userId) : { replies: [], pendingRemovals: [] };
      if (cancelled) return;
      apply(local);
      if (userId) await refresh();
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, apply, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const saveReply = useCallback(
    (input: SaveReplyInput) => {
      if (!userIdRef.current) return;
      if (stateRef.current.replies.some((reply) => reply.sourceKey === input.sourceKey)) return;
      const reply: SavedReply = {
        id: createConversationId(),
        sourceKey: input.sourceKey,
        conversationId: input.conversationId,
        conversationTitle: input.conversationTitle,
        content: input.content.slice(0, MAX_SAVED_REPLY_LENGTH),
        createdAt: new Date().toISOString(),
        synced: false,
      };
      apply({
        replies: sortReplies([reply, ...stateRef.current.replies]),
        pendingRemovals: stateRef.current.pendingRemovals.filter((key) => key !== input.sourceKey),
      });
      persistLocal();
      void uploadPending();
    },
    [apply, persistLocal, uploadPending],
  );

  const removeReply = useCallback(
    (sourceKey: string) => {
      apply({
        replies: stateRef.current.replies.filter((reply) => reply.sourceKey !== sourceKey),
        pendingRemovals: [...new Set([...stateRef.current.pendingRemovals, sourceKey])],
      });
      persistLocal();
      void uploadPending();
    },
    [apply, persistLocal, uploadPending],
  );

  const value = useMemo<SavedRepliesContextValue>(
    () => ({
      replies,
      isSaved: (sourceKey) => replies.some((reply) => reply.sourceKey === sourceKey),
      saveReply,
      removeReply,
      refresh,
    }),
    [replies, saveReply, removeReply, refresh],
  );

  return <SavedRepliesContext.Provider value={value}>{children}</SavedRepliesContext.Provider>;
}

export function useSavedReplies() {
  const context = useContext(SavedRepliesContext);
  if (!context) throw new Error('useSavedReplies must be used inside SavedRepliesProvider.');
  return context;
}
