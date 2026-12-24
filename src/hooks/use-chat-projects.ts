import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  fetchRemoteProjects,
  mergeProjects,
  pushProject,
  readLocalProjects,
  sortProjects,
  writeLocalProjects,
  type StoredProject,
} from '@/lib/chat-projects';
import { authClient } from '@/lib/auth-client';
import { devWarn } from '@/lib/dev-log';

/** The signed-in user's projects, kept on the device and synced to your account like chat history. */
export function useChatProjects() {
  // whose data this is: follows sign-in and sign-out
  const { data: session } = authClient.useSession();
  const userId = session?.user.id ?? null;
  const [projects, setProjects] = useState<StoredProject[]>([]);
  const projectsRef = useRef<StoredProject[]>([]);
  const userIdRef = useRef<string | null>(null);
  const localWrite = useRef(Promise.resolve());
  const syncing = useRef(false);

  const apply = useCallback((next: StoredProject[]) => {
    projectsRef.current = next;
    setProjects(next);
  }, []);

  const persistLocal = useCallback(() => {
    const owner = userIdRef.current;
    if (!owner) return;
    const snapshot = projectsRef.current;
    localWrite.current = localWrite.current
      .then(() => writeLocalProjects(owner, snapshot))
      .catch((error) => devWarn('Unable to save projects on this device:', error));
  }, []);

  const markSynced = useCallback(
    (id: string, updatedAt: string) => {
      apply(projectsRef.current.map((project) =>
        project.id === id && project.updatedAt === updatedAt ? { ...project, synced: true } : project,
      ));
      persistLocal();
    },
    [apply, persistLocal],
  );

  const uploadPending = useCallback(async () => {
    const owner = userIdRef.current;
    if (syncing.current || !owner) return;
    syncing.current = true;
    try {
      for (const project of projectsRef.current.filter((item) => !item.synced)) {
        await pushProject(project, owner);
        markSynced(project.id, project.updatedAt);
      }
    } catch (error) {
      devWarn('Projects will upload when Jarvis can reach your account:', error);
    } finally {
      syncing.current = false;
    }
  }, [markSynced]);

  const refresh = useCallback(async () => {
    const owner = userIdRef.current;
    if (!owner) return;
    try {
      const remote = await fetchRemoteProjects(owner);
      if (userIdRef.current !== owner) return;
      apply(mergeProjects(projectsRef.current, remote));
      persistLocal();
    } catch (error) {
      devWarn('Could not refresh projects from your account:', error);
    }
    await uploadPending();
  }, [apply, persistLocal, uploadPending]);

  useEffect(() => {
    userIdRef.current = userId;
    let cancelled = false;
    void (async () => {
      const local = userId ? await readLocalProjects(userId) : [];
      if (cancelled) return;
      apply(local);
      if (userId) await refresh();
    })();
    return () => {
      cancelled = true;
      userIdRef.current = null; // what is still on its way changes nothing any more
    };
  }, [userId, apply, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  /** Creates or updates a project and moves it to the top of the list. */
  const saveProject = useCallback(
    (id: string, name: string, instructions: string) => {
      const owner = userIdRef.current;
      if (!owner) return;
      const now = new Date().toISOString();
      const existing = projectsRef.current.find((project) => project.id === id);
      const updated: StoredProject = {
        id,
        name: name.trim(),
        instructions: instructions.trim(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        synced: false,
      };
      apply(sortProjects([updated, ...projectsRef.current.filter((project) => project.id !== id)]));
      persistLocal();
      void pushProject(updated, owner)
        .then(() => markSynced(id, now))
        .catch((error) => devWarn('Project saved on this device; upload will retry:', error));
    },
    [apply, markSynced, persistLocal],
  );

  return { projects, saveProject, refresh };
}
