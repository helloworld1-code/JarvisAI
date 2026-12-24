/**
 * A Jarvis Code task in the chat, with a project folder open (src/lib/code/folder.ts): Jarvis works through it a step
 * at a time. Each step goes to Jarvis's server, which asks a free AI model what to do next (server/src/lib/code-agent.ts).
 * Reading, listing and searching happen straight away; edits wait for you to press Allow, unless the mode says
 * otherwise. Nothing here draws anything: each step is reported as data (CodeWork) for the chat to show and save.
 */
import { ApiError, apiFetch } from '@/lib/api';
import type { ChatTurn } from '@/lib/jarvis-chat';

import {
  ToolError,
  addFolderNotice,
  diffLines,
  listFolder,
  openFolder,
  planEdit,
  planWrite,
  readFile,
  revertChange,
  searchProject,
  subscribeToFolder,
  takeFolderNotices,
  type DiffLine,
  type OpenFolder,
  type PlannedChange,
} from './folder';

// ---- limits (the free AI plan allows little text per step; see MAX_STEP_CHARS on the server)
const STEP_BUDGET = 15_000; // characters sent with each step (the server accepts up to 18,000)
const MAX_STEPS = 40; // steps per task, so a confused model can't run forever
const MAX_MESSAGES = 70; // messages sent with each step (the server accepts up to 80)
const MAX_ITEMS = 60; // work items kept with one reply (the server accepts up to 80)

// ---- permission modes: how much Jarvis may do without asking. The folder limit and the secret-file block apply in
// every mode. Commands never run here, so Auto only differs from Accept edits in asking before a new file.
export type CodeMode = 'manual' | 'acceptEdits' | 'auto' | 'plan';
export const CODE_MODES: { id: CodeMode; label: string; detail: string }[] = [
  { id: 'manual', label: 'Manual', detail: 'Asks before every edit.' },
  { id: 'acceptEdits', label: 'Accept edits', detail: 'Changes files without asking.' },
  { id: 'auto', label: 'Auto', detail: 'Edits files without asking, asks before creating new ones.' },
  { id: 'plan', label: 'Plan', detail: 'Only looks around, then shows a plan. Changes nothing until you say go.' },
];
export const codeModeInfo = (id: CodeMode) => CODE_MODES.find((mode) => mode.id === id) ?? CODE_MODES[0]!;

const MODE_KEY = 'jarvis-code.mode';
/** The mode you picked last, kept in this browser */
export function savedCodeMode(): CodeMode {
  try {
    const value = JSON.parse(window.localStorage.getItem(MODE_KEY) ?? 'null');
    return CODE_MODES.some((mode) => mode.id === value) ? value : 'manual';
  } catch {
    return 'manual';
  }
}
export function saveCodeMode(mode: CodeMode) {
  try {
    window.localStorage.setItem(MODE_KEY, JSON.stringify(mode));
  } catch {
    // storage switched off: the mode lasts until the page closes
  }
}

const PLAN_REFUSAL = 'Plan mode is on, so files are not changed and commands are not run. Finish looking around, then present your plan.';
// what Jarvis is told when it asks for a command in the browser, where nothing can run
const NO_COMMANDS =
  'Commands can’t run in this version of Jarvis Code, so this one was not run. Don’t ask to run commands again in this task. When a command is needed (tests, a build, installing a package), finish the file changes, then tell the user exactly which command to run in their own terminal and why.';

// ---- what a task shows and keeps

/** One thing Jarvis did in a task: looked at something, proposed or made a change, wrote a note on the way */
export type CodeItem =
  /** a look around: which tool, and what it looked at (a path, a search), so reads can be grouped ("Read 3 files") */
  | { id: string; kind: 'activity'; text: string; tool?: 'read' | 'list' | 'search' | 'command'; target?: string }
  | { id: string; kind: 'note'; text: string; tone: 'error' | 'muted' }
  | { id: string; kind: 'reply'; text: string }
  | {
      id: string;
      kind: 'change';
      path: string;
      title: string;
      lines: DiffLine[];
      added: number;
      removed: number;
      created: boolean;
      /**
       * asking: waiting for you; allowed / auto (the mode allowed it); declined; skipped (stopped, or the file changed
       * meanwhile); undone (made, then you pressed Undo)
       */
      state: 'asking' | 'allowed' | 'auto' | 'declined' | 'skipped' | 'undone';
      /** what you told Jarvis with your answer */
      note?: string;
    };

/** A task's work, kept with Jarvis's reply in the chat */
export type CodeWork = {
  folder: string;
  mode: CodeMode;
  status: 'working' | 'done' | 'stopped' | 'failed';
  items: CodeItem[];
  /** what's happening right now ("Jarvis is thinking…", a countdown), while working */
  activity?: string;
  /** the reply is a plan (Plan mode) that you can carry out */
  plan?: boolean;
};

/** The task so far in the server's format */
type AgentMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: { id: string; name: string; arguments: string }[] }
  | { role: 'tool'; tool_call_id: string; content: string };

// Each chat's task messages (with Jarvis's tool calls and their results) while the page is open, so a follow-up
// carries on where the task was. After a reload, a chat's task is rebuilt from its messages (see fromChat).
const tasks = new Map<string, AgentMessage[]>();

// The folder each task ran in, by its work, while the page is open. A chat from your account only has the folder's name.
const ranIn = new WeakMap<CodeWork, OpenFolder['id']>();

/** True if a task ran in this folder, so what it read and planned is about the files in it */
export const ranHere = (work: CodeWork, folder: OpenFolder) => (ranIn.has(work) ? ranIn.get(work) === folder.id : work.folder === folder.name);

/** Forgets a chat's task, so its next message starts fresh (a new chat, a deleted one) */
export function forgetCodeTask(chatId: string) {
  tasks.delete(chatId);
}

type Change = Extract<CodeItem, { kind: 'change' }>;

/** What the files changed in a task's work, in a line for Jarvis ("Changed src/a.ts, created src/b.ts") */
function workSummary(work: CodeWork | undefined) {
  const changes = (work?.items ?? []).filter((item): item is Change => item.kind === 'change');
  const done = changes.filter((item) => item.state === 'allowed' || item.state === 'auto');
  const undone = changes.filter((item) => item.state === 'undone');
  if (!done.length && !undone.length) return '';
  const parts = [
    done.length ? `In this step: ${done.map((item) => `${item.created ? 'created' : 'changed'} ${item.path}`).join(', ')}.` : '',
    undone.length ? `The user later undid the changes to ${undone.map((item) => item.path).join(', ')}.` : '',
  ];
  return `\n\n(${parts.filter(Boolean).join(' ')})`;
}

/** A chat's earlier messages as a task, when the page no longer has it: the words only, plus which files changed */
function fromChat(turns: ChatTurn[]): AgentMessage[] {
  const messages: AgentMessage[] = [];
  for (const turn of turns) {
    const text = turn.content.trim();
    if (turn.role === 'user') {
      if (!text) continue;
      // two of your messages in a row (a reply that failed): the server wants Jarvis between them
      if (messages.at(-1)?.role === 'user') messages.push({ role: 'assistant', content: '(no reply)' });
      messages.push({ role: 'user', content: text.slice(0, 4_000) });
    } else if (messages.length) {
      const content = `${text}${workSummary(turn.work)}`.trim();
      if (content) messages.push({ role: 'assistant', content });
    }
  }
  return messages;
}

// ---- fitting a step into the free plan's allowance

const stepSize = (messages: AgentMessage[], folder: OpenFolder) =>
  messages.reduce(
    (sum, turn) =>
      sum + turn.content.length + (turn.role === 'assistant' ? (turn.tool_calls ?? []).reduce((total, call) => total + call.arguments.length, 0) : 0),
    0,
  ) +
  folder.files.length +
  folder.name.length;

/** At most MAX_MESSAGES: the task's first message, then the latest ones, never starting with a tool result */
function trimCount(messages: AgentMessage[]) {
  if (messages.length <= MAX_MESSAGES) return messages;
  let start = messages.length - (MAX_MESSAGES - 1);
  while (start < messages.length && messages[start]!.role === 'tool') start++;
  return [messages[0]!, ...messages.slice(start)];
}

/** The task's messages, with older tool results and replies cut down until the step fits, or null if it can't */
function fitToBudget(messages: AgentMessage[], folder: OpenFolder) {
  const fitted = trimCount(messages).map((turn) => ({ ...turn })) as AgentMessage[];
  const removed = '[Removed to save space. Use the tool again if you need this.]';
  const toolIndexes = fitted.map((turn, index) => (turn.role === 'tool' ? index : -1)).filter((index) => index >= 0);
  // oldest tool results first, keeping the latest two whole
  for (const index of toolIndexes.slice(0, -2)) {
    if (stepSize(fitted, folder) <= STEP_BUDGET) return fitted;
    if (fitted[index]!.content.length > removed.length) fitted[index]!.content = removed;
  }
  // then Jarvis's older replies and the arguments of older edits (the files already hold the result)
  for (const turn of fitted.slice(0, -2)) {
    if (stepSize(fitted, folder) <= STEP_BUDGET) return fitted;
    if (turn.role === 'assistant') {
      if (turn.content.length > 300) turn.content = `${turn.content.slice(0, 300)}…`;
      turn.tool_calls = turn.tool_calls?.map((call) =>
        call.arguments.length > 400 ? { ...call, arguments: JSON.stringify({ note: 'shortened to save space' }) } : call,
      );
    }
  }
  // last resort: shorten the latest results too
  for (const index of toolIndexes.slice(-2)) {
    const over = stepSize(fitted, folder) - STEP_BUDGET;
    if (over <= 0) return fitted;
    const turn = fitted[index]!;
    turn.content = `${turn.content.slice(0, Math.max(500, turn.content.length - over - 100))}\n[Cut short to save space.]`;
  }
  return stepSize(fitted, folder) <= STEP_BUDGET ? fitted : null;
}

// ---- approvals: a change card waits for Allow or Don't allow

type Answer = { allowed: boolean; note?: string };
const pending = new Map<string, (answer: Answer) => void>();

/** Your answer to a change card, with a note for Jarvis if you wrote one */
export function answerChange(itemId: string, allowed: boolean, note?: string) {
  const resolve = pending.get(itemId);
  pending.delete(itemId);
  const trimmed = note?.trim().slice(0, 1_000);
  resolve?.({ allowed, ...(trimmed ? { note: trimmed } : {}) });
}

// ---- Undo: what each change replaced, while the page is open (after a reload, changes can't be undone here)

type Made = { folder: OpenFolder['id']; path: string; before: string; after: string; created: boolean };
const made = new Map<string, Made>();
const inOpenFolder = (change?: Made) => change !== undefined && change.folder === openFolder()?.id;

/** Which of these changes can be undone now: Undo works while the folder that was changed is open */
export function undoable(itemIds: string[]) {
  return itemIds.filter((id) => inOpenFolder(made.get(id)));
}

/**
 * Undoes changes, newest first: each file goes back to how it was before (a file Jarvis created is removed), but only
 * if it still holds exactly what the change left. Returns the ones undone and the files left alone.
 */
export async function undoChanges(itemIds: string[]): Promise<{ undone: string[]; leftAlone: string[]; deleteYourself: string[] }> {
  const undone: string[] = [];
  const leftAlone: string[] = [];
  // the Mac and Windows app never lets the site delete files: new files Jarvis made are listed for you to delete
  const deleteYourself: string[] = [];
  for (const id of [...itemIds].reverse()) {
    const change = made.get(id);
    if (!change) continue;
    if (!inOpenFolder(change)) {
      leftAlone.push(change.path);
      continue;
    }
    try {
      if ((await revertChange(change.path, change.after, change.created ? null : change.before)) === 'reverted') {
        made.delete(id);
        undone.push(id);
        addFolderNotice(`undid Jarvis’s change to ${change.path}`);
      } else leftAlone.push(change.path);
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'NoDeleteError') deleteYourself.push(change.path);
      else leftAlone.push(change.path);
    }
  }
  return { undone, leftAlone, deleteYourself };
}

/** A chat with these changes marked undone; the same list if it has none of them */
export function markUndone(messages: ChatTurn[], undone: string[]): ChatTurn[] {
  const isUndone = (item: CodeItem) => undone.includes(item.id);
  if (!messages.some((turn) => turn.work?.items.some(isUndone))) return messages;
  return messages.map((turn) => {
    if (!turn.work?.items.some(isUndone)) return turn;
    const items = turn.work.items.map((item) => (item.kind === 'change' && isUndone(item) ? { ...item, state: 'undone' as const } : item));
    const work: CodeWork = { ...turn.work, items };
    const folder = ranIn.get(turn.work);
    if (folder !== undefined) ranIn.set(work, folder);
    return { ...turn, work };
  });
}

/** Keeps changes: they can no longer be undone from the chat */
export function keepChanges(itemIds: string[]) {
  for (const id of itemIds) made.delete(id);
}

let counter = 0;
const nextId = () => `w${Date.now().toString(36)}${(++counter).toString(36)}`;

export type CodeTaskOptions = {
  /** the chat this task belongs to (null for a temporary chat, whose task isn't kept) */
  chatId: string | null;
  /** the chat's turns before your message, to rebuild the task after a reload */
  earlier: ChatTurn[];
  text: string;
  folder: OpenFolder;
  /** the mode right now (you can switch while Jarvis works) */
  mode: () => CodeMode;
  signal: AbortSignal;
  /** called after every change to the work or the reply */
  onUpdate: (work: CodeWork, reply: string) => void;
};

/** Runs a task to its end (done, stopped or failed) and returns its work and Jarvis's last reply */
export async function runCodeTask({
  chatId,
  earlier,
  text,
  folder,
  mode,
  signal,
  onUpdate,
}: CodeTaskOptions): Promise<{ work: CodeWork; reply: string }> {
  // in another folder than the chat's last task, Jarvis goes on from the chat's words, not from the files it read there
  const last = earlier.findLast((turn) => turn.work)?.work;
  const moved = last !== undefined && !ranHere(last, folder);
  const messages = [...((!moved && chatId && tasks.get(chatId)) || fromChat(earlier))];
  // what you did since Jarvis's last step (opened another folder, saved a file, pressed Undo), so it doesn't rely on old text
  const since = takeFolderNotices();
  const news = [
    moved ? `The user opened another project folder, “${folder.name}”. What was read, changed or planned before was in the last one, so look at the files here first.` : '',
    since.length ? `Since Jarvis’s last step, the user ${since.join('; ')}.` : '',
  ].filter(Boolean);
  const said = news.length ? `(${news.join(' ')})\n\n${text}` : text;
  // a task stopped in the middle can leave Jarvis's last message last: the server wants yours or a tool result
  messages.push({ role: 'user', content: said.slice(0, 4_000) });
  const work: CodeWork = { folder: folder.name, mode: mode(), status: 'working', items: [], activity: 'Jarvis is thinking…' };
  let reply = '';
  const update = () => onUpdate({ ...work, items: [...work.items] }, reply);
  const add = (item: CodeItem) => {
    work.items.push(item);
    if (work.items.length > MAX_ITEMS) work.items.splice(0, work.items.length - MAX_ITEMS);
    update();
  };
  const note = (textOfNote: string, tone: 'error' | 'muted' = 'error') => add({ id: nextId(), kind: 'note', text: textOfNote, tone });
  // the task ends when you press Stop, and when its folder is closed or another one is opened: it must not carry on there
  const ended = new AbortController();
  const end = () => ended.abort();
  if (signal.aborted) end();
  signal.addEventListener('abort', end, { once: true });
  const stopWatchingFolder = subscribeToFolder(end);
  const stopped = () => ended.signal.aborted;

  /** Shows a change and waits for Allow, or goes ahead when the mode allows it. True to save it. */
  const decide = async (change: PlannedChange) => {
    const { lines, added, removed } = diffLines(change.before, change.after);
    // Manual asks about every change; Auto only about new files; Accept edits never
    const asks = mode() === 'manual' || (mode() === 'auto' && change.created);
    const item: Change = {
      id: nextId(),
      kind: 'change',
      path: change.path,
      title: change.created ? `Create ${change.path}` : change.replacing ? `Replace all of ${change.path}` : `Change ${change.path}`,
      lines,
      added,
      removed,
      created: change.created,
      state: asks ? 'asking' : 'auto',
    };
    add(item);
    if (!asks) return { item, allowed: true };
    work.activity = 'Waiting for you to allow or decline.';
    update();
    const { allowed, note: yourNote } = await new Promise<Answer>((resolve) => {
      pending.set(item.id, resolve);
      const onAbort = () => answerChange(item.id, false);
      ended.signal.addEventListener('abort', onAbort, { once: true });
    });
    item.state = allowed ? 'allowed' : stopped() ? 'skipped' : 'declined';
    if (yourNote) item.note = yourNote;
    work.activity = 'Working…';
    update();
    return { item, allowed, note: yourNote };
  };

  /** Carries out one tool call and returns its result as text for Jarvis */
  const runTool = async (call: { name: string; arguments: string }) => {
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(call.arguments || '{}');
    } catch {
      return 'Those tool arguments weren’t valid JSON. Try again.';
    }
    const activity = (line: string, tool?: 'read' | 'list' | 'search' | 'command', target?: string) =>
      add({ id: nextId(), kind: 'activity', text: line, ...(tool ? { tool } : {}), ...(target ? { target: target.slice(0, 300) } : {}) });
    try {
      switch (call.name) {
        case 'list_files': {
          const result = await listFolder(args.path);
          activity(`Looked in ${(args.path as string) || '.'}`, 'list', (args.path as string) || '.');
          return result;
        }
        case 'read_file': {
          const result = await readFile(args.path, args.start_line, args.end_line);
          activity(`Read ${String(args.path)}${args.start_line ? ` from line ${String(args.start_line)}` : ''}`, 'read', String(args.path));
          return result;
        }
        case 'search': {
          const result = await searchProject(args.query, args.path);
          activity(`Searched for “${String(args.query)}”`, 'search', String(args.query));
          return result;
        }
        case 'edit_file':
        case 'write_file': {
          if (mode() === 'plan') {
            activity(`Plan mode: ${String(args.path)} left as it is`);
            return PLAN_REFUSAL;
          }
          const change =
            call.name === 'edit_file' ? await planEdit(args.path, args.old_text, args.new_text) : await planWrite(args.path, args.content);
          if (stopped()) return 'The user stopped the task.'; // while the file was read: don't ask about it any more
          const { item, allowed, note: yourNote } = await decide(change);
          const withNote = (result: string) => (yourNote ? `${result} The user added a note: “${yourNote}”` : result);
          if (!allowed) return stopped() ? 'The user stopped the task.' : withNote(`The user did not allow this change to ${change.path}.`);
          const result = await change.apply();
          if (!/^(Changed|Created|Replaced) /.test(result)) {
            item.state = 'skipped';
            note(result, 'muted');
          } else made.set(item.id, { folder: folder.id, path: change.path, before: change.exact.before, after: change.exact.after, created: change.created });
          return withNote(result);
        }
        case 'run_command':
          activity(
            `Didn’t run “${String(args.command ?? '').slice(0, 200)}”: Jarvis Code doesn’t run commands here. Run it yourself in a terminal`,
            'command',
            String(args.command ?? ''),
          );
          return NO_COMMANDS;
        default:
          return `There is no tool called ${call.name}.`;
      }
    } catch (error) {
      const message = error instanceof ToolError ? error.message : `That didn’t work: ${error instanceof Error ? error.message : String(error)}`;
      activity(message);
      return message;
    }
  };

  const wait = async (seconds: number) => {
    for (let left = seconds; left > 0; left--) {
      if (stopped()) return;
      work.activity = `The free AI plan’s limit for this minute is used up. Continuing in ${left} s…`;
      update();
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  };

  update();
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      if (stopped()) break;
      const fitted = fitToBudget(messages, folder);
      if (!fitted) {
        note('This task has grown too long for the free AI plan. Start a new chat and ask about a smaller part.');
        work.status = 'failed';
        break;
      }
      work.mode = mode();
      work.activity = 'Jarvis is thinking…';
      update();
      let answer: { message?: { content?: string; tool_calls?: { id: string; name: string; arguments: string }[] } };
      try {
        const response = await apiFetch('/api/code/step', {
          method: 'POST',
          json: { messages: fitted, project: { name: folder.name, ...(folder.files ? { files: folder.files } : {}) }, mode: work.mode },
          signal: ended.signal,
        });
        answer = await response.json();
      } catch (error) {
        if (stopped()) break;
        const retryAfter = error instanceof ApiError ? (error.body as { retryAfter?: unknown } | null)?.retryAfter : undefined;
        if (error instanceof ApiError && error.status === 429 && typeof retryAfter === 'number') {
          // the free plan's per-minute allowance: wait, then try the same step again (not counted as a step)
          await wait(retryAfter);
          step--;
          continue;
        }
        note(error instanceof Error ? error.message : 'Something went wrong. Try again.');
        work.status = 'failed';
        break;
      }
      const message = answer.message;
      if (!message) {
        note('Something went wrong. Try again.');
        work.status = 'failed';
        break;
      }
      const toolCalls = message.tool_calls?.length ? message.tool_calls : undefined;
      messages.push({ role: 'assistant', content: message.content ?? '', ...(toolCalls ? { tool_calls: toolCalls } : {}) });
      const said = message.content?.trim() ?? '';
      if (!toolCalls) {
        // done, or Jarvis needs you; in Plan mode this is the plan, which you can carry out
        reply = said;
        work.plan = work.mode === 'plan' && Boolean(said);
        work.status = 'done';
        break;
      }
      if (said) add({ id: nextId(), kind: 'reply', text: said });
      for (const call of toolCalls) {
        if (stopped()) {
          messages.push({ role: 'tool', tool_call_id: call.id, content: 'The user stopped the task.' });
          continue;
        }
        work.activity = 'Working…';
        update();
        messages.push({ role: 'tool', tool_call_id: call.id, content: await runTool(call) });
      }
      if (step === MAX_STEPS - 1) {
        note(`Jarvis stopped after ${MAX_STEPS} steps. Send a message to keep going.`, 'muted');
        work.status = 'done';
      }
    }
  } finally {
    // a task stopped in the middle leaves tool calls without results: close them so the next message works
    const last = messages.at(-1);
    if (last?.role === 'assistant' && last.tool_calls?.length) {
      for (const call of last.tool_calls) messages.push({ role: 'tool', tool_call_id: call.id, content: 'The user stopped the task.' });
    }
    stopWatchingFolder();
    signal.removeEventListener('abort', end);
    if (stopped() && !signal.aborted) note(`The folder “${folder.name}” was closed, so Jarvis stopped.`, 'muted');
    if (stopped()) work.status = 'stopped';
    else if (work.status === 'working') work.status = 'done';
    // a change still waiting (stopped meanwhile) didn't happen
    for (const item of work.items) if (item.kind === 'change' && item.state === 'asking') item.state = 'skipped';
    delete work.activity;
    if (chatId) tasks.set(chatId, messages);
    update();
  }
  const result: CodeWork = { ...work, items: [...work.items] };
  ranIn.set(result, folder.id);
  return { work: result, reply };
}
