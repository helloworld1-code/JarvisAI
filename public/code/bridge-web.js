// The website's version of the Jarvis Code bridge (bridge.js is the desktop app's). It reaches one folder: the one you
// pick in Chrome or Edge, through the browser's File System Access API, after the browser asks you to allow editing.
// The browser never tells this page where that folder is, only its name, and nothing outside it can be reached.
// Requests go to this site's own /api with your JarvisAI sign-in cookie. There are no commands: a web page can't run
// programs on your computer. app.js uses only the functions below.
'use strict';

(() => {
  if (window.JarvisBridge || typeof window.showDirectoryPicker !== 'function') return;

  // The secret files the desktop app's file permission blocks (desktop/src-tauri/capabilities/code.json): keep the two
  // lists in step. A secret folder is refused anywhere in a path, a secret file name as the last part.
  const SECRET_NAME = /^(\.env|\.env\..*|.*\.(pem|key|p12|pfx|keystore|jks)|id_(rsa|dsa|ecdsa|ed25519).*|\.npmrc|\.netrc|\.pypirc|credentials|credentials\.json|secrets\.json)$/i;
  const SECRET_FOLDER = /^(\.ssh|\.aws|\.gnupg|\.git)$/i;
  const OFF_LIMITS = 'That file is off limits: Jarvis Code never opens secret files such as .env files, keys or the .git folder.';

  let root = null; // the folder you picked
  let rootLabel = ''; // how paths inside it start, for app.js: the folder's name
  let folders = new Map(); // "src/lib" -> that folder's handle, so long walks don't start from the top every time

  /** The browser's error names, in words */
  function plain(error) {
    switch (error?.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return new Error('The browser no longer lets Jarvis use this folder. Press Change folder and pick it again.');
      case 'NotFoundError':
        return new Error('There’s nothing at that path.');
      case 'TypeMismatchError':
        return new Error('That’s a folder where a file was expected, or the other way round.');
      case 'NoModificationAllowedError':
      case 'InvalidModificationError':
      case 'InvalidStateError':
        return new Error('The browser couldn’t save that file. Another program may be using it; try again.');
      default:
        return error instanceof Error ? error : new Error(String(error));
    }
  }
  const plainly =
    (work) =>
    async (...args) => {
      try {
        return await work(...args);
      } catch (error) {
        throw plain(error);
      }
    };

  /** A path from app.js ("<folder>/src/app.ts") as its parts inside the folder, refusing anything odd or secret */
  function partsOf(path) {
    if (!root) throw new Error('No folder is open. Press Open a project folder.');
    if (typeof path !== 'string') throw new Error('That path isn’t valid.');
    const parts = path.split('/');
    if (parts.shift() !== rootLabel) throw new Error('That path isn’t in the folder you picked.');
    parts.forEach((part, index) => {
      if (!part || part === '.' || part === '..') throw new Error('That path isn’t valid.');
      if (SECRET_FOLDER.test(part) || (index === parts.length - 1 && SECRET_NAME.test(part))) throw new Error(OFF_LIMITS);
    });
    return parts;
  }

  /** The folder at these parts (made when create is true) */
  async function folderAt(parts, create = false) {
    let handle = root;
    let key = '';
    for (const part of parts) {
      key = key ? `${key}/${part}` : part;
      let next = folders.get(key);
      if (!next) {
        next = await handle.getDirectoryHandle(part, { create });
        folders.set(key, next);
      }
      handle = next;
    }
    return handle;
  }

  /** The file or folder at a path; throws when there's nothing there */
  async function entryAt(path) {
    const parts = partsOf(path);
    if (!parts.length) return root;
    const parent = await folderAt(parts.slice(0, -1));
    try {
      return await parent.getFileHandle(parts[parts.length - 1]);
    } catch (error) {
      if (error?.name !== 'TypeMismatchError') throw error;
      return folderAt(parts); // it's a folder
    }
  }

  window.JarvisBridge = {
    web: true,
    site: window.location.origin,

    /** A request to Jarvis's API through this site, signed in with the site's own cookie */
    async api(path, { method = 'GET', body, signal } = {}) {
      if (!/^\/api\//.test(path)) throw new Error('Jarvis Code only talks to Jarvis’s own API.');
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
        signal,
      });
      const data = await response.json().catch(() => null);
      return { status: response.status, data };
    },

    /** The browser's folder picker; it also asks you to let this page edit the folder. Null if you back out. */
    async pickFolder() {
      let picked;
      try {
        picked = await window.showDirectoryPicker({ id: 'jarvis-code', mode: 'readwrite' });
      } catch (error) {
        if (error?.name === 'AbortError') return null; // closed the picker, or said no to editing
        throw plain(error);
      }
      if (typeof picked.queryPermission === 'function' && (await picked.queryPermission({ mode: 'readwrite' })) !== 'granted') {
        throw new Error('Jarvis needs your permission to edit this folder. Pick it again and press Edit files.');
      }
      root = picked;
      rootLabel = picked.name.replace(/[\\/]/g, '_') || 'folder';
      folders = new Map();
      return { path: rootLabel, name: picked.name };
    },

    join: async (...parts) => parts.filter(Boolean).join('/'),

    readDir: plainly(async (path) => {
      const folder = await entryAt(path);
      if (folder.kind !== 'directory') throw new Error('That’s a file, not a folder.');
      const entries = [];
      for await (const [name, entry] of folder.entries()) {
        entries.push({ name, isDirectory: entry.kind === 'directory', isFile: entry.kind === 'file', isSymlink: false });
      }
      return entries;
    }),

    readText: plainly(async (path) => {
      const file = await entryAt(path);
      if (file.kind !== 'file') throw new Error('That’s a folder, not a file.');
      return (await file.getFile()).text();
    }),

    /** Saves a file in one go: the browser writes a copy, then puts it in place, so a half-written file is never left */
    writeText: plainly(async (path, text) => {
      const parts = partsOf(path);
      if (!parts.length) throw new Error('A file name is needed.');
      const parent = await folderAt(parts.slice(0, -1));
      const file = await parent.getFileHandle(parts[parts.length - 1], { create: true });
      const writable = await file.createWritable();
      try {
        await writable.write(text);
        await writable.close();
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
    }),

    mkdir: plainly(async (path) => {
      await folderAt(partsOf(path), true);
    }),

    async exists(path) {
      try {
        await entryAt(path);
        return true;
      } catch {
        return false;
      }
    },

    /** The browser doesn't show links (symlinks) to a page, so isSymlink is always false here */
    lstat: plainly(async (path) => {
      const entry = await entryAt(path);
      if (entry.kind === 'directory') return { isFile: false, isDirectory: true, isSymlink: false, size: 0 };
      return { isFile: true, isDirectory: false, isSymlink: false, size: (await entry.getFile()).size };
    }),

    /** This page's saved settings (the permission mode), in this browser's storage for the site */
    async getSaved(key) {
      try {
        const raw = window.localStorage.getItem(`jarvis-code.${key}`);
        return raw === null ? undefined : JSON.parse(raw);
      } catch {
        return undefined;
      }
    },
    async setSaved(key, value) {
      try {
        if (value === undefined || value === null) window.localStorage.removeItem(`jarvis-code.${key}`);
        else window.localStorage.setItem(`jarvis-code.${key}`, JSON.stringify(value));
      } catch {
        // storage switched off: the setting lasts until the page closes
      }
    },
  };
})();
