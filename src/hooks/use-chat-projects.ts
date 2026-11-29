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
import { supabase } from '@/lib/supabase';
import { devWarn } from '@/lib/dev-log';

/** The signed-in user's projects, kept on the device and synced to Supabase like chat history. */
export function useChatProjects() {
  const [userId, setUserId] = useState<string | null>(null);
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
    if (syncing.current || !userIdRef.current) return;
    syncing.current = true;
    try {
      for (const project of projectsRef.current.filter((item) => !item.synced)) {
        await pushProject(project);
        markSynced(project.id, project.updatedAt);
      }
    } catch (error) {
      devWarn('Projects will upload when Jarvis can reach Supabase:', error);
    } finally {
      syncing.current = false;
    }
  }, [markSynced]);

  const refresh = useCallback(async () => {
    if (!userIdRef.current) return;
    const owner = userIdRef.current;
    try {
      const remote = await fetchRemoteProjects();
      if (userIdRef.current !== owner) return;
      apply(mergeProjects(projectsRef.current, remote));
      persistLocal();
    } catch (error) {
      devWarn('Could not refresh projects from Supabase:', error);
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
      const local = userId ? await readLocalProjects(userId) : [];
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

  /** Creates or updates a project and moves it to the top of the list. */
  const saveProject = useCallback(
    (id: string, name: string, instructions: string) => {
      if (!userIdRef.current) return;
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
      void pushProject(updated)
        .then(() => markSynced(id, now))
        .catch((error) => devWarn('Project saved on this device; upload will retry:', error));
    },
    [apply, markSynced, persistLocal],
  );

  return { projects, saveProject, refresh };
}
