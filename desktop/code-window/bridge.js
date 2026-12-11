// The Jarvis Code window's only way to reach the computer and the internet: Tauri's official plugins, which this
// window alone may use (desktop/src-tauri/capabilities/code.json). Files are reachable only inside the folder you picked in
// the folder dialog, and secret files are blocked by the app itself. app.js uses only the functions below, so it can
// also run in a browser with a pretend folder for testing (desktop/code-ui-dev/). The website's version of this file
// is bridge-web.js.
'use strict';

(() => {
  if (window.JarvisBridge) return;
  const tauri = window.__TAURI__;
  if (!tauri) return;

  const SITE = 'https://jarvisai.expo.app';
  const isWindows = /Windows/i.test(navigator.userAgent);
  let storePromise = null;
  const store = () => (storePromise ??= tauri.store.load('jarvis-code.json'));

  window.JarvisBridge = {
    site: SITE,

    /** A request to Jarvis's own API (the only address this window may reach) */
    async api(path, { method = 'GET', body, token, signal } = {}) {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await tauri.http.fetch(`${SITE}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
      const data = await response.json().catch(() => null);
      return { status: response.status, data };
    },

    /** Asks the main JarvisAI window (already signed in) to show "Connect Jarvis Code?" for this challenge */
    connectInApp(challenge) {
      return tauri.core.invoke('connect_code_window', { challenge });
    },

    /** The folder dialog; the folder you pick (and everything inside it) becomes reachable to this window */
    async pickFolder(defaultPath) {
      const picked = await tauri.dialog.open({
        directory: true,
        recursive: true,
        multiple: false,
        title: 'Choose the project folder for Jarvis Code',
        ...(defaultPath ? { defaultPath } : {}),
      });
      if (typeof picked !== 'string') return null;
      return { path: picked, name: await tauri.path.basename(picked) };
    },

    join: (...parts) => tauri.path.join(...parts),
    readDir: (path) => tauri.fs.readDir(path),
    readText: (path) => tauri.fs.readTextFile(path),
    writeText: (path, text) => tauri.fs.writeTextFile(path, text),
    mkdir: (path) => tauri.fs.mkdir(path, { recursive: true }),
    exists: (path) => tauri.fs.exists(path),
    async lstat(path) {
      const info = await tauri.fs.lstat(path);
      return { isFile: info.isFile, isDirectory: info.isDirectory, isSymlink: info.isSymlink, size: info.size };
    },

    /**
     * Runs one command you allowed, in the project folder, through your login shell (zsh on a Mac, cmd on Windows).
     * Output arrives as it's written; kill() stops it.
     */
    async runCommand(command, cwd, onOutput) {
      const program = isWindows ? 'run-cmd' : 'run-zsh';
      // apps opened from the Dock get a short PATH; add the usual Homebrew folders so node, npm and friends are found
      const script = isWindows ? command : `export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"; ${command}`;
      const child = tauri.shell.Command.create(program, [isWindows ? '/C' : '-lc', script], { cwd, encoding: 'utf-8' });
      let resolveExit;
      const exited = new Promise((resolve) => (resolveExit = resolve));
      child.stdout.on('data', (text) => onOutput(text));
      child.stderr.on('data', (text) => onOutput(text));
      child.on('close', (event) => resolveExit({ code: event.code, signal: event.signal }));
      child.on('error', (message) => {
        onOutput(`\n${message}\n`);
        resolveExit({ code: null, signal: null });
      });
      const process = await child.spawn();
      return { exited, kill: () => process.kill() };
    },

    /** The window's saved settings (your sign-in token and the last folder's location), in the app's data folder */
    async getSaved(key) {
      return (await store()).get(key);
    },
    async setSaved(key, value) {
      const saved = await store();
      if (value === undefined || value === null) await saved.delete(key);
      else await saved.set(key, value);
      await saved.save();
    },
  };
})();
