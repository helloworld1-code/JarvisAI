import AsyncStorage from '@react-native-async-storage/async-storage';

import type { CodeItem, CodeWork } from '@/lib/code/task';
import type { DiffLine } from '@/lib/code/folder';
import type { ChatAttachment, ChatTurn, CitedSource, ResearchRun } from '@/lib/jarvis-chat';
import { apiFetch, apiJson } from '@/lib/api';
import { mergeSources } from '@/lib/research-run';

/** "chat" for Jarvis, "code" for Jarvis Code */
export type Workspace = 'chat' | 'code';

export type StoredConversation = {
  id: string;
  title: string;
  /** Which workspace the chat belongs to; chats saved before Jarvis Code have none and are normal chats. */
  mode?: Workspace;
  messages: ChatTurn[];
  createdAt: string;
  updatedAt: string;
  /** The project this chat belongs to, if any. */
  projectId?: string | null;
  /** False until the latest version has been saved to your account. */
  synced: boolean;
};

type AttachmentSummary = { kind: ChatAttachment['kind']; name: string; mimeType: string };

type RemoteConversation = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  projectId: string | null;
  mode?: Workspace;
  messages: { role: ChatTurn['role']; content: string; attachments?: AttachmentSummary[]; sources?: unknown; run?: unknown; work?: unknown }[];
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
  return messages.map((turn) => ({
    role: turn.role,
    content: turn.content,
    ...(turn.attachments?.length ? { attachments: turn.attachments.map(toStorableAttachment) } : {}),
    // an answer keeps the pages it cites and its research checklist, so reopening it needs no new search
    ...(turn.sources?.length ? { sources: turn.sources } : {}),
    ...(turn.run ? { run: turn.run } : {}),
    ...(turn.work ? { work: turn.work } : {}),
  }));
}

const RUN_STATUSES = new Set(['running', 'done', 'failed', 'stopped']);
const STEP_STATUSES = new Set(['queued', 'active', 'done', 'failed', 'blocked', 'cancelled']);
const clip = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');

/** A research run as saved, or undefined if it isn't one (the server checks the same limits) */
function readRun(value: unknown): ResearchRun | undefined {
  const run = value as Partial<Record<keyof ResearchRun, unknown>> | null;
  if (!run || typeof run !== 'object' || typeof run.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(run.id)) return undefined;
  if (typeof run.status !== 'string' || !RUN_STATUSES.has(run.status) || !Array.isArray(run.steps) || !Array.isArray(run.updates)) return undefined;
  return {
    id: run.id,
    status: run.status as ResearchRun['status'],
    steps: run.steps.slice(0, 10).flatMap((value: unknown) => {
      const step = value as { id?: unknown; title?: unknown; status?: unknown; reason?: unknown } | null;
      if (!step || typeof step.status !== 'string' || !STEP_STATUSES.has(step.status)) return [];
      const reason = clip(step.reason, 300);
      return [{ id: clip(step.id, 80), title: clip(step.title, 200), status: step.status as ResearchRun['steps'][number]['status'], ...(reason ? { reason } : {}) }];
    }),
    updates: run.updates.slice(0, 20).flatMap((value: unknown) => {
      const update = value as { id?: unknown; stepId?: unknown; text?: unknown } | null;
      return update && typeof update.text === 'string' ? [{ id: clip(update.id, 80), stepId: clip(update.stepId, 80), text: clip(update.text, 8_000) }] : [];
    }),
    seq: typeof run.seq === 'number' && Number.isInteger(run.seq) ? Math.min(Math.max(run.seq, 0), 10_000) : 0,
  };
}

const WORK_STATUSES = new Set(['working', 'done', 'stopped', 'failed']);
const CHANGE_STATES = new Set(['asking', 'allowed', 'auto', 'declined', 'skipped', 'undone']);
const ACTIVITY_TOOLS = new Set(['read', 'list', 'search', 'command']);
const DIFF_KINDS = new Set(['same', 'added', 'removed']);

/** A Jarvis Code task's work as saved, or undefined if it isn't one (the server checks the same limits) */
function readWork(value: unknown): CodeWork | undefined {
  const work = value as Partial<Record<keyof CodeWork, unknown>> | null;
  if (!work || typeof work !== 'object' || typeof work.status !== 'string' || !WORK_STATUSES.has(work.status) || !Array.isArray(work.items)) return undefined;
  const items = work.items.slice(0, 80).flatMap((value: unknown): CodeItem[] => {
    const item = value as Record<string, unknown> | null;
    if (!item || typeof item.id !== 'string') return [];
    const id = clip(item.id, 40);
    if (item.kind === 'reply') return [{ id, kind: 'reply', text: clip(item.text, 8_000) }];
    if (item.kind === 'activity') {
      const tool = typeof item.tool === 'string' && ACTIVITY_TOOLS.has(item.tool) ? (item.tool as 'read' | 'list' | 'search' | 'command') : undefined;
      const target = clip(item.target, 300);
      return [{ id, kind: 'activity', text: clip(item.text, 500), ...(tool ? { tool } : {}), ...(target ? { target } : {}) }];
    }
    if (item.kind === 'note') return [{ id, kind: 'note', text: clip(item.text, 1_000), tone: item.tone === 'muted' ? 'muted' : 'error' }];
    if (item.kind !== 'change' || !Array.isArray(item.lines) || typeof item.state !== 'string' || !CHANGE_STATES.has(item.state)) return [];
    return [
      {
        id,
        kind: 'change',
        path: clip(item.path, 500),
        title: clip(item.title, 600),
        lines: item.lines.slice(0, 610).flatMap((line: unknown) => {
          const diff = line as { kind?: unknown; text?: unknown } | null;
          return diff && typeof diff.kind === 'string' && DIFF_KINDS.has(diff.kind) ? [{ kind: diff.kind as DiffLine['kind'], text: clip(diff.text, 2_000) }] : [];
        }),
        added: typeof item.added === 'number' ? item.added : 0,
        removed: typeof item.removed === 'number' ? item.removed : 0,
        created: item.created === true,
        // a change still waiting when the chat was saved (the page closed) never happened
        state: item.state === 'asking' ? 'skipped' : (item.state as Extract<CodeItem, { kind: 'change' }>['state']),
        ...(clip(item.note, 1_000) ? { note: clip(item.note, 1_000) } : {}),
      },
    ];
  });
  return {
    folder: clip(work.folder, 120),
    mode: work.mode === 'acceptEdits' || work.mode === 'auto' || work.mode === 'plan' ? work.mode : 'manual',
    // a task still working when the chat was saved stopped when the page closed
    status: work.status === 'working' ? 'stopped' : (work.status as CodeWork['status']),
    items,
    ...(work.plan === true ? { plan: true } : {}),
  };
}

/** What an answer keeps with it: its sources, research run and Jarvis Code work, as the server accepts them */
function extras(sources: unknown, run: unknown, work?: unknown): { sources?: CitedSource[]; run?: ResearchRun; work?: CodeWork } {
  const cited = mergeSources([], sources);
  const research = readRun(run);
  const codeWork = readWork(work);
  return { ...(cited.length ? { sources: cited } : {}), ...(research ? { run: research } : {}), ...(codeWork ? { work: codeWork } : {}) };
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

/**
 * Keeps the chats on this device. A browser has room for about 5 MB per site: if they don't all fit, the ones your
 * account doesn't have yet stay, with as many of the latest others as there is room for (the account has them all).
 */
export async function writeLocalHistory(userId: string, conversations: StoredConversation[]) {
  let kept = conversations;
  for (;;) {
    try {
      return await AsyncStorage.setItem(storageKey(userId), JSON.stringify({ conversations: kept }));
    } catch (error) {
      const inAccount = sortConversations(kept.filter((conversation) => conversation.synced));
      if (!inAccount.length) throw error;
      const latest = new Set(inAccount.slice(0, Math.floor(inAccount.length / 2)));
      kept = kept.filter((conversation) => !conversation.synced || latest.has(conversation));
    }
  }
}

export async function fetchRemoteHistory(owner: string): Promise<StoredConversation[]> {
  const rows = await apiJson<RemoteConversation[]>('/api/conversations', { owner });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    projectId: row.projectId ?? null,
    mode: row.mode === 'code' ? 'code' : 'chat',
    synced: true,
    messages: row.messages.map((message) => ({
      role: message.role,
      content: message.content,
      ...(message.attachments?.length ? { attachments: message.attachments.map(fromSummary) } : {}),
      ...(message.role === 'assistant' ? extras(message.sources, message.run, message.work) : {}),
    })),
  }));
}

// A connection that is lost without a word can leave a request hanging for many minutes, and what comes next waits for
// it. It's tried again later. (The server may need a minute to wake up.)
const REQUEST_LIMIT = 2 * 60_000;

async function giveUpInTime(path: string, init: Parameters<typeof apiFetch>[1]) {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), REQUEST_LIMIT);
  try {
    await apiFetch(path, { ...init, signal: limit.signal });
  } finally {
    clearTimeout(timer);
  }
}

const uploads = new Map<Promise<void>, string>(); // on their way to an account, and which chat each one is
let deletingAllOf: string | null = null; // whose chats are being deleted right now, all of them

/** Saves the whole chat to its owner's account (its details and every message, replacing the previous copy) */
export function pushConversation(conversation: StoredConversation, owner: string): Promise<void> {
  // it would bring the chat back (and is uploaded later if the chats couldn't be deleted)
  if (deletingAllOf === owner) return Promise.reject(new Error('Your chats are being deleted.'));
  const upload = uploadConversation(conversation, owner).finally(() => uploads.delete(upload));
  uploads.set(upload, conversation.id);
  return upload;
}

/** Waits until this chat (or, without one, no chat at all) is on its way: one that arrives after its deletion would stay */
async function uploadsEnded(chat?: string) {
  const left = () => [...uploads].filter(([, id]) => chat === undefined || id === chat).map(([upload]) => upload);
  while (left().length) await Promise.allSettled(left());
}

async function uploadConversation(conversation: StoredConversation, owner: string) {
  await giveUpInTime(`/api/conversations/${conversation.id}`, {
    method: 'PUT',
    owner,
    json: {
      title: conversation.title.trim() || 'New conversation',
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      projectId: conversation.projectId ?? null,
      mode: conversation.mode ?? 'chat',
      messages: conversation.messages.map((turn) => ({
        role: turn.role,
        content: turn.content,
        ...(turn.attachments?.length
          ? { attachments: turn.attachments.map(({ kind, name, mimeType }) => ({ kind, name, mimeType })) }
          : {}),
        ...(turn.role === 'assistant' ? extras(turn.sources, turn.run, turn.work) : {}),
      })),
    },
  });
}

/**
 * Combines both copies; whichever side changed most recently wins for each chat. A chat that hasn't reached your account
 * yet stays as it is here: once it does, the server keeps its messages and those of your other devices. Chats you
 * deleted are left out, and so is a chat that was already uploaded but is no longer in the account (deleted on another
 * device). Chats saved in the last minute are kept, in case they were uploaded just after the account was read.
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
    if (!remoteCopy || !conversation.synced || conversation.updatedAt >= remoteCopy.updatedAt) merged.set(conversation.id, conversation);
  }
  return sortConversations([...merged.values()]);
}

const deletedKey = (userId: string) => `jarvis.chatHistory.deleted.v1.${userId}`;

async function readDeletedIds(userId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(deletedKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

async function writeDeletedIds(userId: string, ids: string[]) {
  await AsyncStorage.setItem(deletedKey(userId), JSON.stringify(ids));
}

/**
 * The chats you deleted, until your account has heard about it: this device remembers them, also after a restart. Each
 * is deleted there once. After that, a chat with the same id is another one: the server gives the extra chat it makes
 * for two devices, "Trip (other copy)", the same id each time (server/src/lib/save-chat.ts).
 */
export function createDeletions() {
  let owner: string | null = null;
  let waiting = new Set<string>();
  const sending = new Map<string, Promise<void>>();
  const deletedAt = new Map<string, number>();

  const remember = async () => {
    if (owner) await writeDeletedIds(owner, [...waiting]).catch(() => undefined);
  };
  const send = (id: string) => {
    const already = sending.get(id);
    if (already) return already;
    const whose = owner ?? undefined;
    const request = (async () => {
      await uploadsEnded(id);
      await giveUpInTime(`/api/conversations/${id}`, { method: 'DELETE', owner: whose });
      deletedAt.set(id, Date.now());
      waiting.delete(id);
      await remember();
    })().finally(() => sending.delete(id));
    sending.set(id, request);
    return request;
  };

  return {
    /** Whose chats these are: brings back what this account hasn't heard about yet */
    async load(userId: string | null) {
      owner = userId;
      waiting = new Set();
      const ids = userId ? await readDeletedIds(userId) : [];
      if (owner === userId) waiting = new Set([...ids, ...waiting]);
    },
    /** Deletes a chat and its messages from your account; fails if it can't be reached, and sendWaiting() tries again */
    async delete(id: string) {
      waiting.add(id);
      void remember();
      await send(id);
    },
    async sendWaiting() {
      for (const id of [...waiting]) await send(id);
    },
    /** The deleted chats that a list of your account's chats may still have, if it was asked for at this time */
    hiddenFrom(askedAt: number): ReadonlySet<string> {
      return new Set([...waiting, ...[...deletedAt].filter(([, time]) => time >= askedAt).map(([id]) => id)]);
    },
    /** Every chat was deleted: nothing is left to wait for */
    async forget() {
      waiting = new Set();
      deletedAt.clear();
      await remember();
    },
  };
}

// Settings → Your data → Delete all chats
type ClearedListener = {
  /** before the chats are deleted: stop the replies being written, or they would save their chats again. The chat list says which chats there are */
  starting?: () => string[] | void;
  /** those chats of this person are gone: take them off the screen right away. A chat started in the meantime stays */
  done: (gone: ReadonlySet<string>, owner: string) => void;
};
const clearedListeners = new Set<ClearedListener>();
export function onHistoryCleared(listener: ClearedListener) {
  clearedListeners.add(listener);
  return () => {
    clearedListeners.delete(listener);
  };
}

/** Deletes every chat in the account and on this device (projects and the Library stay) */
export async function deleteAllHistory(userId: string) {
  const gone = new Set([...clearedListeners].flatMap((listener) => listener.starting?.() ?? []));
  deletingAllOf = userId;
  try {
    await uploadsEnded();
    await giveUpInTime('/api/conversations', { method: 'DELETE', owner: userId });
    await writeLocalHistory(userId, []);
    await writeDeletedIds(userId, []);
    clearedListeners.forEach((listener) => listener.done(gone, userId));
  } finally {
    deletingAllOf = null;
  }
}
