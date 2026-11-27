import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';

export type StoredProject = {
  id: string;
  name: string;
  instructions: string;
  createdAt: string;
  updatedAt: string;
  /** False until the latest version has been saved to Supabase. */
  synced: boolean;
};

export const MAX_PROJECT_NAME_LENGTH = 80;
export const MAX_PROJECT_INSTRUCTIONS_LENGTH = 4000;

type RemoteProject = { id: string; name: string; instructions: string; created_at: string; updated_at: string };

const storageKey = (userId: string) => `jarvis.projects.v1.${userId}`;

export function sortProjects(projects: StoredProject[]) {
  return [...projects].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt));
}

export async function readLocalProjects(userId: string): Promise<StoredProject[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { projects?: StoredProject[] };
    return Array.isArray(parsed.projects) ? sortProjects(parsed.projects) : [];
  } catch {
    return [];
  }
}

export async function writeLocalProjects(userId: string, projects: StoredProject[]) {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify({ projects }));
}

export async function fetchRemoteProjects(): Promise<StoredProject[]> {
  const { data, error } = await supabase
    .from('chat_projects')
    .select('id, name, instructions, created_at, updated_at')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as RemoteProject[]).map((row) => ({
    id: row.id,
    name: row.name,
    instructions: row.instructions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    synced: true,
  }));
}

export async function pushProject(project: StoredProject) {
  const { error } = await supabase.from('chat_projects').upsert({
    id: project.id,
    name: project.name,
    instructions: project.instructions,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
  });
  if (error) throw error;
}

/** Combines both copies; the most recently edited version of each project wins. */
export function mergeProjects(local: StoredProject[], remote: StoredProject[]) {
  const merged = new Map<string, StoredProject>();
  for (const project of remote) merged.set(project.id, project);
  for (const project of local) {
    const remoteCopy = merged.get(project.id);
    if (!remoteCopy || project.updatedAt >= remoteCopy.updatedAt) merged.set(project.id, project);
  }
  return sortProjects([...merged.values()]);
}
