/**
 * Jarvis Code's project folder in the JarvisAI app for Mac and Windows (11.1 and later), right in the main window.
 * The app's own folder dialog picks the folder, and the app's file access (Tauri's fs plugin) reads and writes inside
 * it. The app lets this site use only that: the folder dialog, and reading and writing files inside folders picked
 * in it. Never deleting, never secret files (nor your home folder's dotfiles and Library, nor app data), and no
 * commands (desktop/src-tauri/capabilities/main-folder.json). Those limits are enforced by the app, not here.
 *
 * Two differences from the browser: a picked folder stays allowed by the app until it quits (closing it here only
 * stops this page using it), and files are written in place rather than through a copy.
 *
 * The functions below dress those file calls up as the browser's folder handles, so folder.ts works the same in
 * Chrome, Edge and the app. Links (symlinks) are never followed: they could lead outside the folder.
 */
import { Platform } from 'react-native';

import type { FileHandle, FolderHandle } from '@/lib/code/folder';

type Entry = { name: string; isDirectory: boolean; isFile: boolean; isSymlink: boolean };
type Info = { isDirectory: boolean; isFile: boolean; isSymlink: boolean; size: number };
type Tauri = {
  dialog: { open(options: Record<string, unknown>): Promise<string | string[] | null> };
  fs: {
    readDir(path: string): Promise<Entry[]>;
    readTextFile(path: string): Promise<string>;
    writeTextFile(path: string, text: string): Promise<void>;
    mkdir(path: string, options?: { recursive?: boolean }): Promise<void>;
    lstat(path: string): Promise<Info>;
    remove(path: string): Promise<void>;
  };
  path: { join(...parts: string[]): Promise<string>; basename(path: string): Promise<string> };
};

const tauri = () => (window as unknown as { __TAURI__?: Tauri }).__TAURI__;

/** True in the Mac and Windows app's main window (11.1 and later), which marks itself and carries the file access */
export function canUseDesktopFolder() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const app = tauri();
  return (window as { __JARVIS_DESKTOP_FOLDER__?: unknown }).__JARVIS_DESKTOP_FOLDER__ === true && !!app?.fs && !!app.dialog && !!app.path;
}

/** An error named like the browser's, so folder.ts treats both the same way */
function named(name: string, message: string) {
  const error = new Error(message);
  error.name = name;
  return error;
}
const LINK = () =>
  named('LinkError', 'That path goes through a link (symlink), which could lead outside the project folder, so Jarvis Code won’t follow it.');

/** The app's error text (a plain string) as a named error */
function translate(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  // the app's limits (secret files, the .git folder, links leading outside the folder): not a lost folder
  if (/^forbidden path/i.test(text))
    return named('ForbiddenError', 'That path is off limits in the app: secret files, the .git folder and links that lead outside the folder are blocked.');
  if (/no such file|not found|cannot find|os error 2\b|os error 3\b/i.test(text)) return named('NotFoundError', 'There’s nothing at that path.');
  if (/not allowed|denied|permission/i.test(text)) return named('NotAllowedError', text);
  return error instanceof Error ? error : new Error(text);
}
async function call<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw translate(error);
  }
}

/** A single name, never a path, so nothing can climb out with "../" or a drive letter */
const safeName = (name: string) => !!name && name !== '.' && name !== '..' && !/[/\\]/.test(name) && !/^[A-Za-z]:/.test(name);

/** One step down from a folder */
async function child(parent: string, name: string) {
  if (!safeName(name)) throw named('NotFoundError', 'There’s nothing at that path.');
  return tauri()!.path.join(parent, name);
}

/** What's at a path, or null when there's nothing there */
async function look(path: string): Promise<Info | null> {
  try {
    return await call(() => tauri()!.fs.lstat(path));
  } catch (error) {
    if ((error as Error).name === 'NotFoundError') return null;
    throw error;
  }
}

function fileHandle(path: string, name: string): FileHandle {
  return {
    kind: 'file',
    name,
    async getFile() {
      const info = await look(path);
      if (!info) throw named('NotFoundError', 'There’s nothing at that path.');
      if (info.isSymlink) throw LINK();
      if (info.isDirectory) throw named('TypeMismatchError', 'That’s a folder.');
      return { size: info.size, text: () => call(() => tauri()!.fs.readTextFile(path)) };
    },
    async createWritable() {
      // the whole text is kept until close(), then written in one go
      let text = '';
      return {
        async write(chunk: string) {
          text += chunk;
        },
        async close() {
          const info = await look(path);
          if (info?.isSymlink) throw LINK();
          if (info?.isDirectory) throw named('TypeMismatchError', 'That’s a folder.');
          await call(() => tauri()!.fs.writeTextFile(path, text));
        },
        async abort() {
          text = '';
        },
      };
    },
  };
}

const paths = new WeakMap<FolderHandle, string>(); // where each folder is, which only this file knows

function folderHandle(path: string, name: string): FolderHandle {
  const handle: FolderHandle = {
    kind: 'directory',
    name,
    isSameEntry: async (other) => paths.get(other) === path,
    async *entries() {
      const list = await call(() => tauri()!.fs.readDir(path));
      for (const entry of list) {
        // links are never followed; a name Jarvis couldn't use as a path is skipped rather than ending the listing
        if (entry.isSymlink || (!entry.isDirectory && !entry.isFile) || !safeName(entry.name)) continue;
        const full = await child(path, entry.name);
        yield [entry.name, entry.isDirectory ? folderHandle(full, entry.name) : fileHandle(full, entry.name)] as [string, FileHandle | FolderHandle];
      }
    },
    async getFileHandle(fileName, options) {
      const full = await child(path, fileName);
      const info = await look(full);
      if (!info) {
        // created by the first write, like the browser's handle
        if (options?.create) return fileHandle(full, fileName);
        throw named('NotFoundError', 'There’s nothing at that path.');
      }
      if (info.isSymlink) throw LINK();
      if (info.isDirectory) throw named('TypeMismatchError', 'That’s a folder where a file was expected.');
      return fileHandle(full, fileName);
    },
    async getDirectoryHandle(folderName, options) {
      const full = await child(path, folderName);
      const info = await look(full);
      if (!info) {
        if (!options?.create) throw named('NotFoundError', 'There’s nothing at that path.');
        await call(() => tauri()!.fs.mkdir(full));
        return folderHandle(full, folderName);
      }
      if (info.isSymlink) throw LINK();
      if (!info.isDirectory) throw named('TypeMismatchError', 'That’s a file where a folder was expected.');
      return folderHandle(full, folderName);
    },
    async removeEntry(entryName) {
      // the app never lets the site delete anything (a delete could take whole folders with it); Undo lists the file
      throw named('NoDeleteError', `The app doesn’t delete files: delete ${entryName} yourself.`);
    },
  };
  paths.set(handle, path);
  return handle;
}

/** The app's folder dialog. Returns the folder, or null when you back out. */
export async function pickDesktopFolder(): Promise<FolderHandle | null> {
  const app = tauri()!;
  // recursive: the app lets this window reach everything inside the folder you pick (and nothing else)
  const picked = await call(() =>
    app.dialog.open({ directory: true, recursive: true, multiple: false, title: 'Choose the project folder for Jarvis Code' }),
  );
  if (typeof picked !== 'string') return null;
  if (tooBroad(picked)) {
    throw new Error('That folder is too broad for Jarvis Code: pick your project’s own folder, not your home folder, a drive or the Users folder.');
  }
  return folderHandle(picked, (await app.path.basename(picked)) || 'folder');
}

/** A drive or the top of the disk, the Users folder or someone's home folder: never a project folder */
function tooBroad(path: string) {
  const parts = path.replace(/\\/g, '/').replace(/\/+$/, '').split('/').filter(Boolean);
  if (parts.length && /^[A-Za-z]:$/.test(parts[0]!)) parts.shift(); // C:
  if (parts.length === 0) return true;
  const top = parts[0]!.toLowerCase();
  if ((top === 'users' || top === 'home') && parts.length <= 2) return true;
  return parts.length === 1 && ['volumes', 'system', 'library', 'applications', 'windows', 'program files', 'private', 'etc', 'usr', 'var', 'opt', 'tmp'].includes(top);
}
