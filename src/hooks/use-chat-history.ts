import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  fetchRemoteHistory,
  mergeHistories,
  pushConversation,
  readLocalHistory,
  sortConversations,
  toStorableMessages,
  writeLocalHistory,
  type StoredConversation,
} from '@/lib/chat-history';
import type { ChatTurn } from '@/lib/jarvis-chat';
import { supabase } from '@/lib/supabase';

/**
 * Keeps every normal chat for the signed-in user: on the device first (instant and
 * offline), then in Supabase so it survives reinstalls and appears on other devices.
 * Chats that could not be uploaded stay marked unsynced and are retried.
 */
export function useChatHistory() {
  const [userId, setUserId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<StoredConversation[]>([]);
  const conversationsRef = useRef<StoredConversation[]>([]);
  const userIdRef = useRef<string | null>(null);
  const localWrite = useRef(Promise.resolve());
  const syncing = useRef(false);

  const apply = useCallback((next: StoredConversation[]) => {
    conversationsRef.current = next;
    setConversations(next);
  }, []);

  const persistLocal = useCallback(() => {
    const owner = userIdRef.current;
    if (!owner) return;
    const snapshot = conversationsRef.current;
    localWrite.current = localWrite.current
      .then(() => writeLocalHistory(owner, snapshot))
      .catch((error) => console.warn('Unable to save chat history on this device:', error));
  }, []);

  const markSynced = useCallback(
    (id: string, updatedAt: string) => {
      apply(
        conversationsRef.current.map((conversation) =>
          conversation.id === id && conversation.updatedAt === updatedAt ? { ...conversation, synced: true } : conversation,
        ),
      );
      persistLocal();
    },
    [apply, persistLocal],
  );

  const uploadPending = useCallback(async () => {
    if (syncing.current || !userIdRef.current) return;
    syncing.current = true;
    try {
      for (const conversation of conversationsRef.current.filter((item) => !item.synced)) {
        await pushConversation(conversation);
        markSynced(conversation.id, conversation.updatedAt);
      }
    } catch (error) {
      console.warn('Chat history will upload when Jarvis can reach Supabase:', error);
    } finally {
      syncing.current = false;
    }
  }, [markSynced]);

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
      const local = userId ? await readLocalHistory(userId) : [];
      if (cancelled) return;
      apply(local);
      if (!userId) return;
      try {
        const remote = await fetchRemoteHistory();
        if (cancelled) return;
        apply(mergeHistories(conversationsRef.current, remote));
        persistLocal();
      } catch (error) {
        console.warn('Showing chats saved on this device; Supabase history is unavailable:', error);
      }
      if (!cancelled) await uploadPending();
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, apply, persistLocal, uploadPending]);

  // Pulls chats made on your other devices, then uploads anything still pending here.
  const refresh = useCallback(async () => {
    if (!userIdRef.current) return;
    const owner = userIdRef.current;
    try {
      const remote = await fetchRemoteHistory();
      if (userIdRef.current !== owner) return;
      apply(mergeHistories(conversationsRef.current, remote));
      persistLocal();
    } catch (error) {
      console.warn('Could not refresh chat history from Supabase:', error);
    }
    await uploadPending();
  }, [apply, persistLocal, uploadPending]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  /** Saves a chat (new or updated) and moves it to the top of the history. */
  const saveConversation = useCallback(
    (id: string, title: string, messages: ChatTurn[], projectId: string | null = null) => {
      if (!userIdRef.current || messages.length === 0) return;
      const now = new Date().toISOString();
      const existing = conversationsRef.current.find((conversation) => conversation.id === id);
      const updated: StoredConversation = {
        id,
        title: existing?.title ?? title,
        messages: toStorableMessages(messages),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        // A chat stays in the project it was started in.
        projectId: existing ? (existing.projectId ?? null) : projectId,
        synced: false,
      };
      apply(sortConversations([updated, ...conversationsRef.current.filter((conversation) => conversation.id !== id)]));
      persistLocal();
      void pushConversation(updated)
        .then(() => markSynced(id, now))
        .catch((error) => console.warn('Chat saved on this device; upload will retry:', error));
    },
    [apply, markSynced, persistLocal],
  );

  return { conversations, saveConversation, refresh };
}
