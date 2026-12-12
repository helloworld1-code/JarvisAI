import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  deleteRemoteConversation,
  fetchRemoteHistory,
  mergeHistories,
  onHistoryCleared,
  pushConversation,
  readDeletedIds,
  readLocalHistory,
  sortConversations,
  toStorableMessages,
  writeDeletedIds,
  writeLocalHistory,
  type StoredConversation,
  type Workspace,
} from '@/lib/chat-history';
import type { ChatTurn } from '@/lib/jarvis-chat';
import { authClient } from '@/lib/auth-client';
import { devWarn } from '@/lib/dev-log';

/**
 * Keeps every normal chat for the signed-in user: on the device first (instant and
 * offline), then in your account so it survives reinstalls and appears on other devices.
 * Chats that could not be uploaded stay marked unsynced and are retried.
 */
export function useChatHistory() {
  // whose data this is: follows sign-in and sign-out
  const { data: session } = authClient.useSession();
  const userId = session?.user.id ?? null;
  const [conversations, setConversations] = useState<StoredConversation[]>([]);
  const conversationsRef = useRef<StoredConversation[]>([]);
  const userIdRef = useRef<string | null>(null);
  const localWrite = useRef(Promise.resolve());
  const syncing = useRef(false);
  // chats you deleted that may still be in your account (e.g. deleted while offline)
  const deletedRef = useRef<Set<string>>(new Set());

  const persistDeleted = useCallback(() => {
    const owner = userIdRef.current;
    if (!owner) return;
    void writeDeletedIds(owner, [...deletedRef.current]).catch(() => undefined);
  }, []);

  const deletePending = useCallback(async () => {
    for (const id of [...deletedRef.current]) {
      try {
        await deleteRemoteConversation(id);
      } catch (error) {
        devWarn('A deleted chat will be removed from your account when Jarvis can reach it:', error);
        return;
      }
    }
  }, []);

  /** Merges in the account's copy, and forgets deletions the account has caught up with. */
  const mergeRemote = useCallback(
    (remote: StoredConversation[], fetchedAt: number) => {
      const stillThere = new Set(remote.map((conversation) => conversation.id));
      const before = deletedRef.current.size;
      deletedRef.current = new Set([...deletedRef.current].filter((id) => stillThere.has(id)));
      if (deletedRef.current.size !== before) persistDeleted();
      return mergeHistories(conversationsRef.current, remote, deletedRef.current, fetchedAt);
    },
    [persistDeleted],
  );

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
      .catch((error) => devWarn('Unable to save chat history on this device:', error));
  }, []);

  // Settings deleted every chat: empty this list too, and forget pending deletions
  useEffect(
    () =>
      onHistoryCleared(() => {
        deletedRef.current = new Set();
        apply([]);
        persistLocal();
      }),
    [apply, persistLocal],
  );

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
      devWarn('Chat history will upload when Jarvis can reach your account:', error);
    } finally {
      syncing.current = false;
    }
  }, [markSynced]);

  useEffect(() => {
    userIdRef.current = userId;
    let cancelled = false;
    void (async () => {
      const local = userId ? await readLocalHistory(userId) : [];
      deletedRef.current = new Set(userId ? await readDeletedIds(userId) : []);
      if (cancelled) return;
      apply(local.filter((conversation) => !deletedRef.current.has(conversation.id)));
      if (!userId) return;
      try {
        const fetchedAt = Date.now();
        const remote = await fetchRemoteHistory();
        if (cancelled) return;
        apply(mergeRemote(remote, fetchedAt));
        persistLocal();
      } catch (error) {
        devWarn('Showing chats saved on this device; your account is unavailable:', error);
      }
      if (!cancelled) await deletePending();
      if (!cancelled) await uploadPending();
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, apply, persistLocal, uploadPending, deletePending, mergeRemote]);

  // Pulls chats made on your other devices, then uploads anything still pending here.
  const refresh = useCallback(async () => {
    if (!userIdRef.current) return;
    const owner = userIdRef.current;
    try {
      await deletePending();
      const fetchedAt = Date.now();
      const remote = await fetchRemoteHistory();
      if (userIdRef.current !== owner) return;
      apply(mergeRemote(remote, fetchedAt));
      persistLocal();
    } catch (error) {
      devWarn('Could not refresh chat history from your account:', error);
    }
    await uploadPending();
  }, [apply, persistLocal, uploadPending, deletePending, mergeRemote]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  /** Saves a chat (new or updated) and moves it to the top of the history. */
  const saveConversation = useCallback(
    (id: string, title: string, messages: ChatTurn[], projectId: string | null = null, mode: Workspace = 'chat') => {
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
        // and in the workspace (Chat or Code) it was started in
        mode: existing ? (existing.mode ?? 'chat') : mode,
        synced: false,
      };
      apply(sortConversations([updated, ...conversationsRef.current.filter((conversation) => conversation.id !== id)]));
      persistLocal();
      void pushConversation(updated)
        .then(() => markSynced(id, now))
        .catch((error) => devWarn('Chat saved on this device; upload will retry:', error));
    },
    [apply, markSynced, persistLocal],
  );

  /** Deletes a chat from this device and from your account (or as soon as the account can be reached). */
  const deleteConversation = useCallback(
    (id: string) => {
      deletedRef.current.add(id);
      persistDeleted();
      apply(conversationsRef.current.filter((conversation) => conversation.id !== id));
      persistLocal();
      void deleteRemoteConversation(id).catch((error) =>
        devWarn('Chat deleted on this device; it will be removed from your account later:', error),
      );
    },
    [apply, persistDeleted, persistLocal],
  );

  /** Renames a chat or moves it to another project (null: no project); the new title is kept on later saves. */
  const updateConversation = useCallback(
    (id: string, changes: { title?: string; projectId?: string | null }) => {
      const existing = conversationsRef.current.find((conversation) => conversation.id === id);
      if (!existing) return;
      const now = new Date().toISOString();
      const updated: StoredConversation = {
        ...existing,
        ...(changes.title !== undefined ? { title: changes.title.trim().slice(0, 200) || existing.title } : {}),
        ...(changes.projectId !== undefined ? { projectId: changes.projectId } : {}),
        updatedAt: now,
        synced: false,
      };
      apply(sortConversations([updated, ...conversationsRef.current.filter((conversation) => conversation.id !== id)]));
      persistLocal();
      void pushConversation(updated)
        .then(() => markSynced(id, now))
        .catch((error) => devWarn('Chat change saved on this device; upload will retry:', error));
    },
    [apply, markSynced, persistLocal],
  );

  return { conversations, saveConversation, updateConversation, refresh, deleteConversation };
}
