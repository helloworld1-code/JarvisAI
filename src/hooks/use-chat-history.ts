import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '@/lib/api';
import {
  createDeletions,
  fetchRemoteHistory,
  mergeHistories,
  onHistoryCleared,
  pushConversation,
  readLocalHistory,
  sortConversations,
  toStorableMessages,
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
  const uploading = useRef<Promise<void> | null>(null); // the chats that wait for your account, on their way there
  const [deletions] = useState(createDeletions);
  const clearedAt = useRef(0); // when Settings last deleted every chat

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

  // Settings deleted every chat: empty this list too, and forget pending deletions. A chat you started in the meantime
  // stays: it hasn't been uploaded yet
  useEffect(
    () =>
      onHistoryCleared({
        starting: () => conversationsRef.current.map((conversation) => conversation.id),
        done: (gone, owner) => {
          if (userIdRef.current !== owner) return;
          clearedAt.current = Date.now();
          void deletions.forget();
          apply(conversationsRef.current.filter((conversation) => !conversation.synced && !gone.has(conversation.id)));
          persistLocal();
        },
      }),
    [apply, deletions, persistLocal],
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

  const uploadPending = useCallback(() => {
    const upload = async (owner: string) => {
      for (const { id } of conversationsRef.current.filter((item) => !item.synced)) {
        // the chat as it is by now: it may have been saved again meanwhile, or deleted
        const conversation = conversationsRef.current.find((item) => item.id === id);
        if (!conversation || conversation.synced) continue;
        try {
          await pushConversation(conversation, owner);
          markSynced(id, conversation.updatedAt);
        } catch (error) {
          // the account refuses this one (its project isn't there yet, or it's too long): the others can still go
          if (!(error instanceof ApiError && [400, 404, 413].includes(error.status))) throw error;
          devWarn('A chat stays on this device for now:', error);
        }
      }
    };
    // a second refresh waits for the chats that are already on their way: until then the account doesn't list them, as
    // if they had been deleted
    if (!uploading.current && userIdRef.current) {
      uploading.current = upload(userIdRef.current)
        .catch((error) => devWarn('Chat history will upload when Jarvis can reach your account:', error))
        .finally(() => {
          uploading.current = null;
        });
    }
    return uploading.current;
  }, [markSynced]);

  /**
   * Sends what your account hasn't heard about yet, then shows its chats, with those from your other devices. In this
   * order, because the account keeps the messages of both when two devices went on in the same chat, and then has the
   * chat as it should show here.
   */
  const refresh = useCallback(async () => {
    const owner = userIdRef.current;
    if (!owner) return;
    await deletions
      .sendWaiting()
      .catch((error) => devWarn('A deleted chat will be removed from your account when Jarvis can reach it:', error));
    await uploadPending();
    try {
      const askedAt = Date.now();
      const remote = await fetchRemoteHistory(owner);
      if (userIdRef.current !== owner || clearedAt.current >= askedAt) return;
      apply(mergeHistories(conversationsRef.current, remote, deletions.hiddenFrom(askedAt), askedAt));
      persistLocal();
    } catch (error) {
      devWarn('Showing chats saved on this device; your account is unavailable:', error);
    }
  }, [apply, deletions, persistLocal, uploadPending]);

  useEffect(() => {
    userIdRef.current = userId;
    let cancelled = false;
    void (async () => {
      const local = userId ? await readLocalHistory(userId) : [];
      await deletions.load(userId);
      if (cancelled) return;
      const deleted = deletions.hiddenFrom(Date.now());
      apply(local.filter((conversation) => !deleted.has(conversation.id)));
      await refresh();
    })();
    return () => {
      cancelled = true;
      userIdRef.current = null; // what is still on its way changes nothing any more
    };
  }, [userId, apply, deletions, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  /** Saves a chat (new or updated) and moves it to the top of the history. */
  const saveConversation = useCallback(
    (id: string, title: string, messages: ChatTurn[], projectId: string | null = null, mode: Workspace = 'chat') => {
      const owner = userIdRef.current;
      if (!owner || messages.length === 0) return;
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
      void pushConversation(updated, owner)
        .then(() => markSynced(id, now))
        .catch((error) => devWarn('Chat saved on this device; upload will retry:', error));
    },
    [apply, markSynced, persistLocal],
  );

  /** Deletes a chat from this device and from your account (or as soon as the account can be reached). */
  const deleteConversation = useCallback(
    (id: string) => {
      apply(conversationsRef.current.filter((conversation) => conversation.id !== id));
      persistLocal();
      void deletions
        .delete(id)
        .catch((error) => devWarn('Chat deleted on this device; it will be removed from your account later:', error));
    },
    [apply, deletions, persistLocal],
  );

  /**
   * Renames a chat, moves it to another project (null: no project) or changes something in its messages as they are
   * now; the new title is kept on later saves.
   */
  const updateConversation = useCallback(
    (id: string, changes: { title?: string; projectId?: string | null; messages?: (messages: ChatTurn[]) => ChatTurn[] }) => {
      const owner = userIdRef.current;
      const existing = conversationsRef.current.find((conversation) => conversation.id === id);
      if (!owner || !existing) return;
      const now = new Date().toISOString();
      const updated: StoredConversation = {
        ...existing,
        ...(changes.title !== undefined ? { title: changes.title.trim().slice(0, 200) || existing.title } : {}),
        ...(changes.projectId !== undefined ? { projectId: changes.projectId } : {}),
        ...(changes.messages ? { messages: changes.messages(existing.messages) } : {}),
        updatedAt: now,
        synced: false,
      };
      apply(sortConversations([updated, ...conversationsRef.current.filter((conversation) => conversation.id !== id)]));
      persistLocal();
      void pushConversation(updated, owner)
        .then(() => markSynced(id, now))
        .catch((error) => devWarn('Chat change saved on this device; upload will retry:', error));
    },
    [apply, markSynced, persistLocal],
  );

  return { conversations, saveConversation, updateConversation, refresh, deleteConversation };
}
