/**
 * Jarvis Code's project folder on the website: the one folder you pick in Chrome or Edge, reached through the
 * browser's File System Access API after the browser asks you to allow editing. The browser never tells the page
 * where the folder is, only its name, and nothing outside it can be reached. Secret files (.env, keys, the .git
 * folder) are refused everywhere: the list is in the terminal app's package (cli/lib/secrets.js), shared by both.
 *
 * In the JarvisAI app for Mac and Windows (11.1 and later) the same folder opens in the main window, through the app's
 * own folder dialog and file access instead (desktop-folder.ts).
 *
 * The folder stays open while the page does; reloading closes it here (the browser asks again next time; the app keeps
 * allowing a picked folder until it quits, see desktop/src-tauri/capabilities/main-folder.json).
 */
import { Platform } from 'react-native';

import { canUseDesktopFolder, pickDesktopFolder } from '@/lib/code/desktop-folder';

import { holdsPrivateKey, isSecretPath, KEY_INSIDE, OFF_LIMITS } from '../../../cli/lib/secrets.js';

/** The browser's folder handles, as much of them as Jarvis Code uses (the app's are made to match, desktop-folder.ts) */
export type FileHandle = {
  kind: 'file';
  name: string;
  /** The Mac and Windows app gives no bytes */
  getFile(): Promise<{ size: number; text(): Promise<string>; arrayBuffer?(): Promise<ArrayBuffer> }>;
  createWritable(): Promise<Writable>;
};
export type FolderHandle = {
  kind: 'directory';
  name: string;
  entries(): AsyncIterable<[string, FileHandle | FolderHandle]>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FolderHandle>;
  removeEntry(name: string): Promise<void>;
  isSameEntry?(other: FolderHandle): Promise<boolean>;
  queryPermission?(options: { mode: 'readwrite' }): Promise<string>;
};
type Writable = { write(text: string): Promise<void>; close(): Promise<void>; abort(): Promise<void> };
type Picker = (options: { id: string; mode: 'readwrite' }) => Promise<FolderHandle>;

const READ_LINES = 200;
/** the most text one tool result sends back to Jarvis */
export const RESULT_CHARS = 6_000;
const SKIP_FOLDERS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.expo',
  '.turbo',
  '.cache',
  'target',
  'vendor',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'Pods',
  'DerivedData',
  '.gradle',
  '.idea',
]);

/** A problem Jarvis can fix itself (a wrong path, text not found): its message goes back to Jarvis as the result */
export class ToolError extends Error {}

/** True where a page can edit a folder you pick: Chrome and Edge on a computer, and the Mac and Windows app */
export function canOpenFolder() {
  if (canUseDesktopFolder()) return true;
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
  );
}

export type OpenFolder = {
  /** which of the folders you opened on this page it is: two of them can have the same name */
  id: number;
  name: string;
  files: string;
};

/** A file open in the editor. It belongs to the folder it was opened in, whichever folder is open by now */
export type OpenFile = { folder: OpenFolder['id']; path: string };

let root: FolderHandle | null = null;
let rootName = '';
let handles = new Map<string, FolderHandle>(); // "src/lib" -> its handle, so long walks don't start from the top
let current: OpenFolder | null = null; // the same object until the folder changes (React reads it as a store)
const known: FolderHandle[] = []; // every folder opened on this page
const listeners = new Set<() => void>();

/** A file you saved or created yourself in the Files panel, with its added and removed lines so far */
export type YourSave = { path: string; added: number; removed: number; created: boolean };
let saves: YourSave[] = []; // a new array whenever it changes (React reads it as a store)
const saveListeners = new Set<() => void>();
// what you did in the folder since Jarvis's last step ("saved src/a.ts"), told to Jarvis with your next message
let notices: string[] = [];

/** Your own saves and new files in this folder, while the page is open */
export function yourSaves() {
  return saves;
}

/** Calls back when you save or create a file */
export function subscribeToSaves(listener: () => void) {
  saveListeners.add(listener);
  return () => {
    saveListeners.delete(listener);
  };
}

function recordSave(path: string, added: number, removed: number, created: boolean) {
  const before = saves.find((save) => save.path === path);
  saves = [
    ...saves.filter((save) => save.path !== path),
    { path, added: (before?.added ?? 0) + added, removed: (before?.removed ?? 0) + removed, created: before?.created ?? created },
  ];
  saveListeners.forEach((listener) => listener());
}

/** Something to tell Jarvis with your next message ("undid Jarvis's change to src/a.ts") */
export function addFolderNotice(text: string) {
  notices = [...notices.filter((notice) => notice !== text), text].slice(-20);
}

/** What you did in the folder since Jarvis's last step, once: the list is emptied */
export function takeFolderNotices() {
  const taken = notices;
  notices = [];
  return taken;
}

function forgetSaves() {
  saves = [];
  notices = [];
  saveListeners.forEach((listener) => listener());
}

/** The open folder, or null */
export function openFolder(): OpenFolder | null {
  return current;
}

/** Calls back when a folder is opened or closed */
export function subscribeToFolder(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The browser's error names, in words */
function plain(error: unknown) {
  switch ((error as { name?: string } | null)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return new ToolError('Jarvis can no longer use this folder. Open the folder again.');
    case 'NotFoundError':
      return new ToolError('There’s nothing at that path.');
    case 'TypeMismatchError':
      return new ToolError('That’s a folder where a file was expected, or the other way round.');
    case 'NoModificationAllowedError':
    case 'InvalidModificationError':
    case 'InvalidStateError':
      return new ToolError('That file couldn’t be saved. Another program may be using it; try again.');
    default:
      return error instanceof Error ? error : new Error(String(error));
  }
}

/** A folder's number on this page: its own if you open it again, otherwise the next one */
async function numberOf(picked: FolderHandle) {
  for (const [index, folder] of known.entries()) if (await picked.isSameEntry?.(folder).catch(() => false)) return index + 1;
  return known.push(picked);
}

/**
 * The browser's folder picker; it also asks you to let this page edit the folder. Returns the folder, or null when
 * you back out. Throws with a readable message otherwise.
 */
export async function pickFolder(): Promise<OpenFolder | null> {
  let picked: FolderHandle;
  try {
    if (canUseDesktopFolder()) {
      // the Mac and Windows app: its own folder dialog
      const fromApp = await pickDesktopFolder();
      if (!fromApp) return null;
      picked = fromApp;
    } else {
      const picker = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
      picked = await picker({ id: 'jarvis-code', mode: 'readwrite' });
    }
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') return null; // closed the picker, or said no
    throw plain(error);
  }
  if (typeof picked.queryPermission === 'function' && (await picked.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    throw new Error('Jarvis needs your permission to edit this folder. Pick it again and press Edit files.');
  }
  const id = await numberOf(picked);
  root = picked;
  rootName = picked.name || 'folder';
  handles = new Map();
  forgetSaves();
  // said at once, before the new folder is listed: a task still running in the last one stops here (task.ts)
  const opened: OpenFolder = { id, name: rootName, files: '' };
  current = opened;
  listeners.forEach((listener) => listener());
  opened.files = await listFolder('.').then(
    (list) => list.slice(0, 2_500),
    () => '',
  );
  return opened;
}

/** Closes the folder: Jarvis can't reach it again until you pick it */
export function closeFolder() {
  root = null;
  rootName = '';
  handles = new Map();
  current = null;
  forgetSaves();
  listeners.forEach((listener) => listener());
}

// ---- paths: always inside the folder, never a secret file

function pathParts(relative: unknown) {
  if (typeof relative !== 'string') throw new ToolError('A path is needed, like "src/app.ts".');
  const cleaned = relative.trim().replace(/\\/g, '/');
  if (cleaned.startsWith('/') || /^[A-Za-z]:/.test(cleaned) || cleaned.startsWith('~')) {
    throw new ToolError('Paths must be inside the project folder and relative to it, like "src/app.ts".');
  }
  const parts: string[] = [];
  for (const segment of cleaned.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (!parts.length) throw new ToolError('That path goes outside the project folder.');
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  return parts;
}

/** True for a path Jarvis Code never opens (a folder's ends with "/"); the open folder's own name counts too */
const isSecret = (path: string) => isSecretPath(`${rootName}/${path}`);

/** A path's parts and how it's shown ("src/app.ts", "." for the folder), refusing secret files */
function inside(relative: unknown, isFolder = false) {
  if (!root) throw new ToolError('No folder is open. Open a project folder first.');
  const parts = pathParts(relative);
  const display = parts.join('/') || '.';
  if (isSecret(isFolder || !parts.length ? `${display}/` : display)) throw new ToolError(OFF_LIMITS);
  return { parts, display };
}

async function folderAt(parts: string[], create = false): Promise<FolderHandle> {
  let handle = root!;
  const known = handles; // if another folder is opened meanwhile, this walk's finds must not go in that folder's list
  let key = '';
  for (const part of parts) {
    key = key ? `${key}/${part}` : part;
    let next = known.get(key);
    if (!next) {
      next = await handle.getDirectoryHandle(part, { create });
      known.set(key, next);
    }
    handle = next;
  }
  return handle;
}

/** The file or folder at these parts, or null when there's nothing there */
async function entryAt(parts: string[]): Promise<FileHandle | FolderHandle | null> {
  if (!parts.length) return root;
  try {
    const parent = await folderAt(parts.slice(0, -1));
    try {
      return await parent.getFileHandle(parts[parts.length - 1]!);
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== 'TypeMismatchError') throw error;
      return await folderAt(parts);
    }
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'NotFoundError' || (error as { name?: string } | null)?.name === 'TypeMismatchError')
      return null;
    throw plain(error);
  }
}

async function readText(handle: FileHandle) {
  try {
    return await (await handle.getFile()).text();
  } catch (error) {
    throw plain(error);
  }
}

const MARK = '\uFEFF'; // a byte-order mark: some files start with one (Excel needs it to show accents in a CSV)
const withoutMark = (text: string) => (text.startsWith(MARK) ? text.slice(1) : text);
/** The new text of a file, starting with a byte-order mark if the file does */
const keepMark = (before: string, after: string) => (before.startsWith(MARK) ? MARK + withoutMark(after) : after);
/** Text for the change card */
const shown = (text: string) => withoutMark(text).replace(/\r\n/g, '\n');

/**
 * A file's text exactly as it's saved, or null when it isn't UTF-8 text: reading swaps what isn't UTF-8 for "\uFFFD",
 * so saving that text would damage the file.
 */
async function exactText(handle: FileHandle): Promise<string | null> {
  try {
    const file = await handle.getFile();
    const text = file.arrayBuffer ? decoded(await file.arrayBuffer()) : exactBySize(await file.text(), file.size);
    return text?.includes('\u0000') ? null : text;
  } catch (error) {
    throw plain(error);
  }
}
function decoded(bytes: ArrayBuffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); // (ignoreBOM: it stays in the text)
  } catch {
    return null;
  }
}
/**
 * Without the bytes, the size shows what reading changed: a byte-order mark (three bytes) is left out, and "\uFFFD" takes
 * three bytes. Only the first three bytes of a longer character, cut off there, can't be told from it.
 */
function exactBySize(text: string, size: number) {
  const leftOut = size - new TextEncoder().encode(text).length;
  return leftOut === 0 ? text : leftOut === 3 ? MARK + text : null;
}

/** The exact text of a file to change; throws for the ones Jarvis Code leaves alone */
async function textToChange(file: FileHandle, display: string) {
  const text = await exactText(file);
  if (text === null) {
    throw new ToolError(
      `${display} isn’t saved as UTF-8 text, so Jarvis Code leaves it as it is: saving it could break its accented letters and symbols. To change it, first save it as UTF-8 in your editor.`,
    );
  }
  if (holdsPrivateKey(text)) throw new ToolError(KEY_INSIDE);
  return text;
}

async function writeText(parts: string[], text: string) {
  try {
    const parent = await folderAt(parts.slice(0, -1), true);
    const file = await parent.getFileHandle(parts[parts.length - 1]!, { create: true });
    // the browser writes a copy, then puts it in place, so a half-written file is never left (the Mac and Windows app
    // writes in place, so a crash mid-write there could leave a partial file)
    const writable = await file.createWritable();
    try {
      await writable.write(text);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
  } catch (error) {
    throw plain(error);
  }
}

// ---- the tools Jarvis can use

export async function listFolder(relative?: unknown) {
  const { parts, display } = inside(relative || '.', true);
  const folder = await entryAt(parts);
  if (!folder) throw new ToolError(`There is no folder at ${display}.`);
  if (folder.kind !== 'directory') throw new ToolError(`${display} is a file; use read_file.`);
  const names: { name: string; folder: boolean }[] = [];
  try {
    for await (const [name, entry] of folder.entries()) {
      // everything is listed (Jarvis may need to know node_modules or dist exist) except the off-limits .git folder
      if (entry.kind === 'directory' && isSecret(`${display}/${name}/`)) continue;
      names.push({ name, folder: entry.kind === 'directory' });
    }
  } catch (error) {
    throw plain(error);
  }
  names.sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
  const shown = names.slice(0, 200).map((entry) => (entry.folder ? `${entry.name}/` : entry.name));
  let text = `${display}:\n${shown.join('\n') || '(empty folder)'}`;
  if (names.length > shown.length) text += `\n…and ${names.length - shown.length} more`;
  return text;
}

export async function readFile(relative: unknown, startLine?: unknown, endLine?: unknown) {
  const { parts, display } = inside(relative);
  const file = await entryAt(parts);
  if (!file) throw new ToolError(`There is no file at ${display}.`);
  if (file.kind !== 'file') throw new ToolError(`${display} is a folder; use list_files.`);
  if ((await file.getFile()).size > 2_000_000) throw new ToolError(`${display} is too big to read (over 2 MB).`);
  const text = await readText(file);
  if (text.includes('\u0000')) throw new ToolError(`${display} isn’t a text file.`);
  if (holdsPrivateKey(text)) throw new ToolError(KEY_INSIDE);
  const lines = text.split(/\r?\n/);
  const start = Math.max(1, Number.isInteger(startLine) ? (startLine as number) : 1);
  const end = Math.min(lines.length, Number.isInteger(endLine) ? (endLine as number) : start + READ_LINES - 1, start + READ_LINES - 1);
  const width = String(end).length;
  let body = '';
  for (let number = start; number <= end; number++) {
    const line = `${String(number).padStart(width)}| ${lines[number - 1]}\n`;
    if (body.length + line.length > RESULT_CHARS - 200) {
      body += `(stopped at line ${number - 1} to keep this short; read on with start_line=${number})\n`;
      return `${display} (lines ${start}–${number - 1} of ${lines.length}):\n${body}`;
    }
    body += line;
  }
  const more = end < lines.length ? `(${lines.length - end} more lines; read on with start_line=${end + 1})\n` : '';
  return `${display} (lines ${start}–${end} of ${lines.length}):\n${body}${more}`;
}

export async function searchProject(query: unknown, relative?: unknown) {
  if (typeof query !== 'string' || !query.trim()) throw new ToolError('Say what text to search for.');
  const needle = query.toLowerCase();
  const start = inside(relative || '.', true);
  const first = await entryAt(start.parts);
  if (!first || first.kind !== 'directory') throw new ToolError(`There is no folder at ${start.display}.`);
  const matches: string[] = [];
  let filesSeen = 0;
  const walk = async (folder: FolderHandle, display: string) => {
    if (matches.length >= 40 || filesSeen >= 1_500) return;
    let entries: [string, FileHandle | FolderHandle][];
    try {
      entries = [];
      for await (const entry of folder.entries()) entries.push(entry);
    } catch {
      return;
    }
    for (const [name, entry] of entries) {
      if (matches.length >= 40 || filesSeen >= 1_500) return;
      const childDisplay = display === '.' ? name : `${display}/${name}`;
      if (entry.kind === 'directory') {
        if (SKIP_FOLDERS.has(name) || isSecret(`${childDisplay}/`)) continue;
        await walk(entry, childDisplay);
        continue;
      }
      if (isSecret(childDisplay)) continue;
      let text: string;
      try {
        const blob = await entry.getFile();
        if (blob.size > 300_000) continue;
        filesSeen++;
        text = await blob.text();
      } catch {
        continue;
      }
      if (text.includes('\u0000') || holdsPrivateKey(text)) continue;
      const lines = text.split(/\r?\n/);
      for (let index = 0; index < lines.length && matches.length < 40; index++) {
        if (lines[index]!.toLowerCase().includes(needle)) matches.push(`${childDisplay}:${index + 1}: ${lines[index]!.trim().slice(0, 160)}`);
      }
    }
  };
  await walk(first, start.display);
  if (!matches.length) return `No matches for "${query}" in ${start.display}.`;
  return `${matches.length}${matches.length === 40 ? '+' : ''} matches for "${query}":\n${matches.join('\n')}`.slice(0, RESULT_CHARS);
}

/** A change Jarvis wants to make, worked out but not yet saved: apply() saves it once you allow it */
export type PlannedChange = {
  path: string;
  /** the file as it was and as it will be (\n line endings), to show the difference */
  before: string;
  after: string;
  created: boolean;
  /** replacing a whole file that exists */
  replacing: boolean;
  /** the file exactly as it is and as it will be saved (line endings kept), for Undo */
  exact: { before: string; after: string };
  apply(): Promise<string>;
};

/** The answer of apply() when the folder was closed, or another one opened, before the change was saved */
const folderClosed = (display: string) => `${display} wasn’t changed: its folder was closed.`;

/** Works out an edit (old_text replaced by new_text, once) without saving it */
export async function planEdit(relative: unknown, oldText: unknown, newText: unknown): Promise<PlannedChange> {
  if (typeof oldText !== 'string' || !oldText) throw new ToolError('old_text is needed: copy the exact text to replace from the file.');
  if (typeof newText !== 'string') throw new ToolError('new_text is needed.');
  const { parts, display } = inside(relative);
  const from = root;
  const file = await entryAt(parts);
  if (!file || file.kind !== 'file') throw new ToolError(`There is no file at ${display}. Use write_file to create one.`);
  const before = await textToChange(file, display);
  // files with Windows line endings: match the model's text the same way
  const crlf = before.includes('\r\n');
  const find = crlf ? oldText.replace(/\r?\n/g, '\r\n') : oldText;
  const replacement = crlf ? newText.replace(/\r?\n/g, '\r\n') : newText;
  const count = before.split(find).length - 1;
  if (count === 0) throw new ToolError(`old_text wasn’t found in ${display}. Read the file again and copy the text exactly.`);
  if (count > 1) throw new ToolError(`old_text appears ${count} times in ${display}. Include more surrounding lines so it appears once.`);
  const after = before.replace(find, () => replacement);
  return {
    path: display,
    before: shown(before),
    after: shown(after),
    created: false,
    replacing: false,
    exact: { before, after },
    async apply() {
      if (root !== from) return folderClosed(display);
      // the file may have changed while you were deciding: don't overwrite your own edits
      const now = await entryAt(parts);
      if (!now || now.kind !== 'file' || (await exactText(now)) !== before)
        return `${display} changed while waiting, so the edit was not made. Read it again first.`;
      if (root !== from) return folderClosed(display); // checked again right before the write
      await writeText(parts, after);
      return `Changed ${display}.`;
    },
  };
}

/** Works out writing a whole file (new, or replacing one) without saving it */
export async function planWrite(relative: unknown, content: unknown): Promise<PlannedChange> {
  if (typeof content !== 'string') throw new ToolError('content is needed.');
  if (content.length > 200_000) throw new ToolError('That file is too big to write in one go.');
  const { parts, display } = inside(relative);
  if (!parts.length) throw new ToolError('A file name is needed.');
  const from = root;
  const existing = await entryAt(parts);
  if (existing?.kind === 'directory') throw new ToolError(`${display} is a folder.`);
  const before = existing ? await textToChange(existing, display) : '';
  const after = keepMark(before, content);
  return {
    path: display,
    before: shown(before),
    after: shown(after),
    created: !existing,
    replacing: Boolean(existing),
    exact: { before, after },
    async apply() {
      if (root !== from) return folderClosed(display);
      const now = await entryAt(parts);
      if ((now ? (now.kind === 'file' ? await exactText(now) : null) : '') !== before)
        return `${display} changed while waiting, so it was not written. Read it again first.`;
      if (root !== from) return folderClosed(display);
      await writeText(parts, after);
      return existing ? `Replaced ${display}.` : `Created ${display}.`;
    },
  };
}

// ---- showing a change

export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string };

function linesOf(text: string) {
  if (!text) return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * The lines a change removes and adds, with two unchanged lines either side. Only the block between the first and the
 * last changed line is shown, at most 300 lines each way, which keeps the card (and the saved chat) small.
 */
export function diffLines(before: string, after: string): { lines: DiffLine[]; added: number; removed: number } {
  const oldLines = linesOf(before);
  const newLines = linesOf(after);
  let head = 0;
  while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) head++;
  let tail = 0;
  while (
    tail < oldLines.length - head &&
    tail < newLines.length - head &&
    oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]
  )
    tail++;
  const removed = oldLines.length - head - tail;
  const added = newLines.length - head - tail;
  const lines: DiffLine[] = [
    ...oldLines.slice(Math.max(0, head - 2), head).map((text) => ({ kind: 'same' as const, text })),
    ...oldLines
      .slice(head, oldLines.length - tail)
      .slice(0, 300)
      .map((text) => ({ kind: 'removed' as const, text })),
    ...newLines
      .slice(head, newLines.length - tail)
      .slice(0, 300)
      .map((text) => ({ kind: 'added' as const, text })),
    ...oldLines.slice(oldLines.length - tail, oldLines.length - tail + 2).map((text) => ({ kind: 'same' as const, text })),
  ];
  if (!removed && !added) {
    lines.push({
      kind: 'same',
      text: !after ? '(an empty file)' : before === after ? '(no change)' : '(only the line endings or the final newline change)',
    });
  }
  return { lines, added, removed };
}

// ---- the file tree and editor in the side panel: you browse and edit the folder yourself

export type FolderEntry = { name: string; path: string; folder: boolean; secret: boolean };

/** A folder's entries for the file tree, folders first ("." is the project folder itself) */
export async function folderEntries(relative: string): Promise<FolderEntry[]> {
  const { parts, display } = inside(relative, true);
  const folder = await entryAt(parts);
  if (!folder || folder.kind !== 'directory') throw new ToolError(`There is no folder at ${display}.`);
  const entries: FolderEntry[] = [];
  try {
    for await (const [name, entry] of folder.entries()) {
      const path = display === '.' ? name : `${display}/${name}`;
      const isFolder = entry.kind === 'directory';
      entries.push({ name, path, folder: isFolder, secret: isSecret(isFolder ? `${path}/` : path) });
    }
  } catch (error) {
    throw plain(error);
  }
  return entries.sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
}

/** A whole text file for the editor; throws for secret and very big files, and for those that aren't UTF-8 text */
export async function openTextFile({ folder, path }: OpenFile) {
  if (current?.id !== folder) throw new ToolError(`${path} can’t be opened: its folder was closed.`);
  const { parts, display } = inside(path);
  const file = await entryAt(parts);
  if (!file || file.kind !== 'file') throw new ToolError(`There is no file at ${display}.`);
  if ((await file.getFile()).size > 1_000_000) throw new ToolError(`${display} is too big to edit here (over 1 MB).`);
  return withoutMark(await textToChange(file, display));
}

/**
 * Saves your edit from the editor. If the file changed since you opened it (Jarvis edited it, say), nothing is saved
 * and the answer says so, so neither version is lost.
 */
export async function saveTextFile({ folder, path }: OpenFile, openedText: string, text: string): Promise<'saved' | 'changed'> {
  if (current?.id !== folder) throw new ToolError(folderClosed(path));
  const from = root;
  const { parts, display } = inside(path);
  const now = await entryAt(parts);
  const before = now?.kind === 'file' ? await exactText(now) : null;
  if (root !== from) throw new ToolError(folderClosed(display));
  if (before === null || withoutMark(before) !== openedText) return 'changed';
  await writeText(parts, keepMark(before, text));
  if (root !== from) return 'saved'; // another folder is open by now: this isn't one of the changes there
  const { added, removed } = diffLines(openedText, text);
  recordSave(parts.join('/'), added, removed, false);
  addFolderNotice(`edited ${parts.join('/')} themselves`);
  return 'saved';
}

/** Creates an empty file, or a folder, at a path inside the folder (missing folders on the way are made too) */
export async function createEntry(relative: string, kind: 'file' | 'folder') {
  const { parts, display } = inside(relative, kind === 'folder');
  if (!parts.length) throw new ToolError('Type a name, like "notes.md" or "src/new-file.ts".');
  const from = root;
  if (await entryAt(parts)) throw new ToolError(`There’s already something at ${display}.`);
  if (root !== from) throw new ToolError(`${display} wasn’t created: its folder was closed.`);
  try {
    if (kind === 'folder') await folderAt(parts, true);
    else await writeText(parts, '');
  } catch (error) {
    throw plain(error);
  }
  if (root !== from) return display; // another folder is open by now, as in saveTextFile
  if (kind === 'file') recordSave(display, 0, 0, true);
  addFolderNotice(`created the ${kind} ${display}`);
  return display;
}

/**
 * Puts a file back the way it was before a change (Undo): "restore" is its earlier text, or null to remove a file
 * the change created. Only if the file still holds exactly what the change left; otherwise it's left alone.
 */
export async function revertChange(relative: string, expected: string, restore: string | null): Promise<'reverted' | 'changed'> {
  const { parts } = inside(relative);
  const from = root;
  const now = await entryAt(parts);
  if (!now || now.kind !== 'file' || (await exactText(now)) !== expected || root !== from) return 'changed';
  try {
    if (restore === null) await (await folderAt(parts.slice(0, -1))).removeEntry(parts[parts.length - 1]!);
    else await writeText(parts, restore);
  } catch (error) {
    // the app can't delete files (NoDeleteError): the caller lists the file for you to delete
    if ((error as { name?: string } | null)?.name === 'NoDeleteError') throw error;
    throw plain(error);
  }
  return 'reverted';
}

/**
 * The folder's git branch, read from .git/HEAD for the Environment panel ("main", or "detached at 1a2b3c4"), or null
 * when it isn't a git folder. Only this page reads it: Jarvis is never given anything from the .git folder.
 */
export async function gitBranch(): Promise<string | null> {
  if (!root) return null;
  try {
    const head = (await readText(await (await root.getDirectoryHandle('.git')).getFileHandle('HEAD'))).trim();
    const branch = /^ref: refs\/heads\/(.+)$/.exec(head)?.[1];
    if (branch) return branch.slice(0, 120);
    return /^[0-9a-f]{40}$/i.test(head) ? `detached at ${head.slice(0, 7)}` : null;
  } catch {
    return null;
  }
}
