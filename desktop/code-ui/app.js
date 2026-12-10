// The Jarvis Code window: you pick a project folder and describe a task; Jarvis works through it a step at a time.
// Each step goes to Jarvis's server, which asks a free AI model what to do next (server/src/lib/code-agent.ts).
// Reading, listing and searching happen straight away; every edit and every command waits for you to press Allow.
// Everything shown on screen is built from text nodes, never from HTML, so nothing a model writes can become code.
'use strict';

(() => {
  const bridge = window.JarvisBridge;

  // ---- limits (the free AI plan allows little text per step; see MAX_STEP_CHARS on the server)
  const STEP_BUDGET = 15_000; // characters sent with each step (the server accepts up to 18,000)
  const MAX_STEPS = 40; // steps per task, so a confused model can't run forever
  const MAX_MESSAGES = 70; // messages sent with each step (the server accepts up to 80)
  const READ_LINES = 200;
  const RESULT_CHARS = 6_000; // the most text one tool result sends back
  const COMMAND_TIMEOUT_MS = 120_000;
  const POLL_MS = 3_000;
  const SIGN_IN_GIVE_UP_MS = 10 * 60 * 1000;
  const SKIP_FOLDERS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.expo', '.turbo', '.cache', 'target', 'vendor', 'coverage', '__pycache__', '.venv', 'venv', 'Pods', 'DerivedData', '.gradle', '.idea']);

  // ---- permission modes: how much Jarvis may do without asking. The folder limit and the secret-file block apply
  // in every mode. Shift+Tab in the message box switches to the next mode.
  const MODES = [
    { id: 'manual', label: 'Manual', detail: 'Asks before every edit and every command.' },
    { id: 'acceptEdits', label: 'Accept edits', detail: 'Changes files without asking. Asks before every command.' },
    { id: 'auto', label: 'Auto', detail: 'Changes files and runs simple checks (tests, builds, git status) without asking. Asks before other commands.' },
    { id: 'plan', label: 'Plan', detail: 'Only looks around, then shows a plan. Changes nothing until you say go.' },
  ];
  const modeInfo = (id) => MODES.find((mode) => mode.id === id) ?? MODES[0];

  /**
   * The commands Auto mode runs without asking: one test, build, lint or read-only git command, nothing chained,
   * redirected or substituted, and no paths outside the folder. Everything else asks. (These still run the project's
   * own scripts, which is what makes them useful; that's why Manual is the default.)
   */
  const SIMPLE_CHECKS = [
    /^(npm|pnpm|yarn|bun) (run )?(test|lint|build|typecheck|type-check|check|format:check)( --?[\w-]+)*$/,
    /^node --test( [\w./-]+)*$/,
    /^(python3? -m )?pytest( --?[\w-]+| [\w./:-]+)*$/,
    /^go (test|build|vet)( --?[\w-]+| [\w./-]+)*$/,
    /^cargo (test|build|check|clippy)( --?[\w-]+)*$/,
    /^dotnet (build|test)( --?[\w-]+)*$/,
    /^git (status|diff|log|show)( --?[\w-]+| [\w./-]+)*$/,
  ];
  function isSimpleCheck(command) {
    const text = command.trim().replace(/[ \t]+/g, ' ');
    if (/[;&|<>`$(){}\\\n\r*?]/.test(text)) return false; // chaining, redirection, substitution, globs
    if (/(^|[\s/])\.\.(?=[\s/]|$)|~|(^| )\//.test(text)) return false; // paths leaving the folder (".." as a step, ~ or /)
    if (/--(output|ext-diff|textconv|exec|upload-pack|config)\b| -c /.test(text)) return false; // git options that write or run things
    return SIMPLE_CHECKS.some((pattern) => pattern.test(text));
  }
  const PLAN_REFUSAL = 'Plan mode is on, so files are not changed and commands are not run. Finish looking around, then present your plan.';

  // ---- state
  const state = {
    token: null,
    email: '',
    folder: null, // { path, name, files }
    messages: [], // the task so far, in the server's format
    mode: 'manual',
    busy: false,
    stopRequested: false,
    abort: null,
    killCommand: null,
    pendingDecision: null,
  };

  // ---- small DOM helpers (text only)
  const $ = (selector) => document.querySelector(selector);
  function el(tag, options = {}, children = []) {
    const node = document.createElement(tag);
    if (options.className) node.className = options.className;
    if (options.text !== undefined) node.textContent = options.text;
    if (options.attrs) for (const [name, value] of Object.entries(options.attrs)) node.setAttribute(name, value);
    if (options.onClick) node.addEventListener('click', options.onClick);
    for (const child of children) if (child) node.append(child);
    return node;
  }
  const button = (label, onClick, className = 'button') => el('button', { className, text: label, attrs: { type: 'button' }, onClick });

  const transcript = $('#transcript');
  const statusLine = $('#status');
  const input = $('#task');
  const sendButton = $('#send');
  const stopButton = $('#stop');

  function scrollToEnd() {
    transcript.scrollTop = transcript.scrollHeight;
  }
  function addItem(node) {
    transcript.append(node);
    scrollToEnd();
    return node;
  }
  function setStatus(text) {
    statusLine.textContent = text;
  }

  // ---- showing Jarvis's replies: paragraphs, `inline code` and ``` code blocks (as text)
  function renderReply(text) {
    const box = el('div', { className: 'reply' });
    const parts = text.split(/```/);
    parts.forEach((part, index) => {
      if (index % 2 === 1) {
        const newline = part.indexOf('\n');
        const code = newline >= 0 ? part.slice(newline + 1) : part;
        box.append(el('pre', {}, [el('code', { text: code.replace(/\n$/, '') })]));
        return;
      }
      for (const paragraph of part.split(/\n{2,}/)) {
        if (!paragraph.trim()) continue;
        const p = el('p');
        paragraph.split(/`([^`\n]+)`/).forEach((piece, i) => {
          if (i % 2) return p.append(el('code', { text: piece }));
          // **bold**, still as text
          piece.split(/\*\*([^*\n]+)\*\*/).forEach((run, j) => p.append(j % 2 ? el('strong', { text: run }) : document.createTextNode(run)));
        });
        box.append(p);
      }
    });
    return box;
  }

  // ---- signing in (through the main JarvisAI window, where you're already signed in)
  function base64url(bytes) {
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  // the same short code the main window shows (src/lib/desktop-signin.ts)
  function pairingCode(challenge) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let value = 0;
    for (const char of challenge.slice(0, 8)) value = (value * 64 + Math.max(0, alphabet.indexOf(char))) % 100_000_000;
    const digits = String(value).padStart(8, '0');
    return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  }

  let signInRun = 0;
  async function signIn() {
    const run = ++signInRun;
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    renderSignedOut({ code: pairingCode(challenge) });
    try {
      await bridge.connectInApp(challenge);
    } catch (error) {
      renderSignedOut({ error: `Jarvis Code couldn’t ask the JarvisAI window to connect: ${String(error)}` });
      return;
    }
    const startedAt = Date.now();
    while (run === signInRun && Date.now() - startedAt < SIGN_IN_GIVE_UP_MS) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (run !== signInRun) return;
      let answer;
      try {
        answer = await bridge.api('/api/auth/desktop-signin/poll', { method: 'POST', body: { verifier, token: true } });
      } catch {
        continue; // a dropped connection: keep waiting
      }
      if (answer.status === 200 && answer.data?.status === 'done' && typeof answer.data.token === 'string') {
        state.token = answer.data.token;
        await bridge.setSaved('token', state.token);
        await loadAccount();
        return;
      }
    }
    if (run === signInRun) renderSignedOut({ error: 'That took too long, so it was stopped. Press Sign in to try again.' });
  }

  async function loadAccount() {
    if (!state.token) return renderSignedOut();
    try {
      const me = await bridge.api('/api/me', { token: state.token });
      if (me.status === 401) {
        state.token = null;
        await bridge.setSaved('token', null);
        return renderSignedOut({ error: 'You were signed out. Sign in again to keep going.' });
      }
      if (me.status !== 200) return renderSignedOut({ error: 'Jarvis’s server didn’t answer. Check your connection and try again.' });
      state.email = me.data?.email ?? '';
    } catch {
      return renderSignedOut({ error: 'Jarvis’s server didn’t answer. Check your connection and try again.' });
    }
    renderHeader();
    renderWelcome();
  }

  async function signOut() {
    signInRun++;
    if (state.token) await bridge.api('/api/me/sign-out', { method: 'POST', token: state.token }).catch(() => null);
    state.token = null;
    state.email = '';
    await bridge.setSaved('token', null);
    newTask();
    renderSignedOut();
  }

  // ---- the header and the empty states
  function renderHeader() {
    const account = $('#account');
    account.replaceChildren();
    if (state.token) account.append(el('span', { className: 'muted', text: state.email }), button('Sign out', () => void signOut(), 'link'));
    const folder = $('#folder');
    folder.replaceChildren();
    if (state.token) {
      if (state.folder) folder.append(el('span', { className: 'folder-name', text: state.folder.name, attrs: { title: state.folder.path } }), button('Change folder', () => void chooseFolder(), 'link'));
      else folder.append(button('Open a project folder', () => void chooseFolder(), 'button small'));
    }
    const ready = Boolean(state.token && state.folder);
    input.disabled = !ready;
    input.placeholder = !state.token ? 'Sign in first' : !state.folder ? 'Open a project folder first' : 'Describe what to change, for example “Add a dark mode toggle to the settings page”';
    updateButtons();
  }

  function renderSignedOut({ code, error } = {}) {
    renderHeader();
    const card = el('section', { className: 'card center' }, [
      el('h2', { text: 'Sign in to Jarvis Code' }),
      el('p', { className: 'muted', text: 'Jarvis Code uses your JarvisAI account. Press Sign in, then press Connect in the JarvisAI window.' }),
    ]);
    if (code) {
      card.append(el('p', { text: 'Check that the JarvisAI window shows this code:' }), el('div', { className: 'pairing', text: code, attrs: { 'aria-label': `Code ${code}` } }));
      card.append(el('p', { className: 'muted', text: 'Waiting for you to press Connect…' }), button('Cancel', () => { signInRun++; renderSignedOut(); }, 'link'));
    } else {
      card.append(button('Sign in', () => void signIn()));
    }
    if (error) card.append(el('p', { className: 'error', text: error, attrs: { role: 'alert' } }));
    transcript.replaceChildren(card);
  }

  function renderWelcome() {
    if (state.messages.length) return;
    const card = el('section', { className: 'card center' });
    if (!state.folder) {
      card.append(
        el('h2', { text: 'Open a project folder' }),
        el('p', { className: 'muted', text: 'Jarvis Code reads and edits files only inside the folder you pick. The mode button below sets how much it asks first. Secret files such as .env and keys are always off limits.' }),
        button('Open a project folder', () => void chooseFolder()),
      );
    } else {
      card.append(
        el('h2', { text: `Working in ${state.folder.name}` }),
        el('p', { className: 'muted', text: `Describe what you want done. Jarvis looks through your files on its own. ${modeInfo(state.mode).label} mode: ${modeInfo(state.mode).detail}` }),
        el('p', { className: 'muted small', text: 'Jarvis Code runs on free AI models, which allow only a little text a minute. Expect a short wait between steps, and keep tasks small.' }),
      );
    }
    transcript.replaceChildren(card);
  }

  // ---- the project folder
  async function chooseFolder() {
    if (state.busy) return;
    const last = await bridge.getSaved('lastFolder').catch(() => undefined);
    let picked;
    try {
      picked = await bridge.pickFolder(typeof last === 'string' ? last : undefined);
    } catch (error) {
      setStatus(`The folder couldn’t be opened: ${String(error)}`);
      return;
    }
    if (!picked) return;
    state.folder = { path: picked.path, name: picked.name, files: '' };
    await bridge.setSaved('lastFolder', picked.path).catch(() => undefined);
    try {
      state.folder.files = (await listFolder('.')).slice(0, 2_500);
    } catch {
      state.folder.files = '';
    }
    newTask();
    renderHeader();
    input.focus();
  }

  // ---- paths: always inside the folder, never through a link, never a secret file
  class ToolError extends Error {}

  function pathParts(relative) {
    if (typeof relative !== 'string') throw new ToolError('A path is needed, like "src/app.ts".');
    const cleaned = relative.trim().replace(/\\/g, '/');
    if (cleaned.startsWith('/') || /^[A-Za-z]:/.test(cleaned) || cleaned.startsWith('~')) {
      throw new ToolError('Paths must be inside the project folder and relative to it, like "src/app.ts".');
    }
    const parts = [];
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

  const SECRET_NAME = /^(\.env(\..*)?|\.npmrc|\.netrc|\.pypirc|credentials(\.json)?|secrets\.json|id_(rsa|dsa|ecdsa|ed25519).*)$|\.(pem|key|p12|pfx|keystore|jks)$/i;
  const SECRET_FOLDER = /^(\.ssh|\.aws|\.gnupg|\.git)$/i;
  function isSecret(parts) {
    return parts.some((part, index) => (index === parts.length - 1 ? SECRET_NAME.test(part) || SECRET_FOLDER.test(part) : SECRET_FOLDER.test(part)));
  }

  /** The full path for a project-relative path, refusing secret files and links that could lead outside the folder */
  async function resolveInside(relative) {
    const parts = pathParts(relative);
    if (isSecret(parts)) throw new ToolError('That file is off limits: Jarvis Code never opens secret files such as .env files, keys or the .git folder.');
    let current = state.folder.path;
    for (const part of parts) {
      current = await bridge.join(current, part);
      let info = null;
      try {
        info = await bridge.lstat(current);
      } catch {
        break; // doesn't exist (yet): nothing further can be a link
      }
      if (info.isSymlink) throw new ToolError('That path goes through a link, which could lead outside the project folder, so Jarvis Code won’t follow it.');
    }
    return { full: current, display: parts.join('/') || '.' };
  }

  // ---- the tools
  async function listFolder(relative) {
    const { full, display } = await resolveInside(relative || '.');
    const entries = await bridge.readDir(full);
    const names = entries
      // everything is listed (Jarvis may need to know node_modules or dist exist) except the off-limits .git folder
      .filter((entry) => !(entry.isDirectory && SECRET_FOLDER.test(entry.name)))
      .sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name))
      .map((entry) => (entry.isDirectory ? `${entry.name}/` : entry.isSymlink ? `${entry.name} (link)` : entry.name));
    const shown = names.slice(0, 200);
    let text = `${display}:\n${shown.join('\n') || '(empty folder)'}`;
    if (names.length > shown.length) text += `\n…and ${names.length - shown.length} more`;
    return text;
  }

  async function readFile(relative, startLine, endLine) {
    const { full, display } = await resolveInside(relative);
    const info = await bridge.lstat(full).catch(() => null);
    if (!info) throw new ToolError(`There is no file at ${display}.`);
    if (info.isDirectory) throw new ToolError(`${display} is a folder; use list_files.`);
    if (info.size > 2_000_000) throw new ToolError(`${display} is too big to read (over 2 MB).`);
    const text = await bridge.readText(full);
    if (text.includes('\u0000')) throw new ToolError(`${display} isn’t a text file.`);
    const lines = text.split(/\r?\n/);
    const start = Math.max(1, Number.isInteger(startLine) ? startLine : 1);
    const end = Math.min(lines.length, Number.isInteger(endLine) ? endLine : start + READ_LINES - 1, start + READ_LINES - 1);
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

  async function searchProject(query, relative) {
    if (typeof query !== 'string' || !query.trim()) throw new ToolError('Say what text to search for.');
    const needle = query.toLowerCase();
    const start = await resolveInside(relative || '.');
    const matches = [];
    let filesSeen = 0;
    const walk = async (full, display) => {
      if (matches.length >= 40 || filesSeen >= 1_500) return;
      let entries;
      try {
        entries = await bridge.readDir(full);
      } catch {
        return;
      }
      for (const entry of entries) {
        if (matches.length >= 40 || filesSeen >= 1_500) return;
        if (entry.isSymlink) continue;
        const childDisplay = display === '.' ? entry.name : `${display}/${entry.name}`;
        if (entry.isDirectory) {
          if (SKIP_FOLDERS.has(entry.name) || SECRET_FOLDER.test(entry.name)) continue;
          await walk(await bridge.join(full, entry.name), childDisplay);
          continue;
        }
        if (SECRET_NAME.test(entry.name)) continue;
        const childFull = await bridge.join(full, entry.name);
        const info = await bridge.lstat(childFull).catch(() => null);
        if (!info || info.size > 300_000) continue;
        filesSeen++;
        let text;
        try {
          text = await bridge.readText(childFull);
        } catch {
          continue;
        }
        if (text.includes('\u0000')) continue;
        const lines = text.split(/\r?\n/);
        for (let index = 0; index < lines.length && matches.length < 40; index++) {
          if (lines[index].toLowerCase().includes(needle)) matches.push(`${childDisplay}:${index + 1}: ${lines[index].trim().slice(0, 160)}`);
        }
      }
    };
    await walk(start.full, start.display);
    if (!matches.length) return `No matches for "${query}" in ${start.display}.`;
    return `${matches.length}${matches.length === 40 ? '+' : ''} matches for "${query}":\n${matches.join('\n')}`.slice(0, RESULT_CHARS);
  }

  // ---- approvals: a card with Allow / Don't allow; nothing changes until you press Allow
  function askToAllow(card, allowLabel) {
    return new Promise((resolve) => {
      const actions = el('div', { className: 'actions' });
      const decide = (allowed) => {
        state.pendingDecision = null;
        actions.replaceChildren(el('span', { className: allowed ? 'allowed' : 'denied', text: allowed ? 'Allowed' : 'Not allowed' }));
        card.classList.add('decided');
        resolve(allowed);
      };
      const allow = button(allowLabel, () => decide(true));
      actions.append(allow, button('Don’t allow', () => decide(false), 'button secondary'));
      card.append(actions);
      state.pendingDecision = decide;
      addItem(card);
      allow.focus();
      setStatus('Waiting for you to allow or decline.');
    });
  }

  /** What the current mode says about an edit or a command: 'ask', 'go' (without asking) or 'refuse' (Plan) */
  function gate(kind, command) {
    if (state.mode === 'plan') return 'refuse';
    if (kind === 'edit') return state.mode === 'manual' ? 'ask' : 'go';
    return state.mode === 'auto' && isSimpleCheck(command) ? 'go' : 'ask';
  }

  /** Asks with the card, or (when the mode allows it) shows the card as done without asking. True to go ahead. */
  async function allowed(card, kind, allowLabel, command) {
    if (gate(kind, command) === 'ask') return askToAllow(card, allowLabel);
    card.classList.add('decided');
    card.append(el('p', { className: 'muted small', text: `Done without asking (${modeInfo(state.mode).label} mode).` }));
    addItem(card);
    return true;
  }

  function diffView(oldText, newText) {
    const view = el('div', { className: 'diff' });
    const oldLines = oldText ? oldText.split('\n') : [];
    const newLines = newText.split('\n');
    // trim the lines both sides share at the start and end, so the change itself stands out
    let head = 0;
    while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) head++;
    let tail = 0;
    while (tail < oldLines.length - head && tail < newLines.length - head && oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]) tail++;
    const context = (line) => view.append(el('div', { className: 'line same', text: `  ${line}` }));
    oldLines.slice(Math.max(0, head - 2), head).forEach(context);
    oldLines.slice(head, oldLines.length - tail).slice(0, 300).forEach((line) => view.append(el('div', { className: 'line removed', text: `− ${line}` })));
    newLines.slice(head, newLines.length - tail).slice(0, 300).forEach((line) => view.append(el('div', { className: 'line added', text: `+ ${line}` })));
    oldLines.slice(oldLines.length - tail, oldLines.length - tail + 2).forEach(context);
    return view;
  }

  async function editFile(relative, oldText, newText) {
    if (gate('edit') === 'refuse') return PLAN_REFUSAL;
    if (typeof oldText !== 'string' || !oldText) throw new ToolError('old_text is needed: copy the exact text to replace from the file.');
    if (typeof newText !== 'string') throw new ToolError('new_text is needed.');
    const { full, display } = await resolveInside(relative);
    const info = await bridge.lstat(full).catch(() => null);
    if (!info || !info.isFile) throw new ToolError(`There is no file at ${display}. Use write_file to create one.`);
    const before = await bridge.readText(full);
    // files with Windows line endings: match the model's text the same way
    const crlf = before.includes('\r\n');
    const find = crlf ? oldText.replace(/\r?\n/g, '\r\n') : oldText;
    const replacement = crlf ? newText.replace(/\r?\n/g, '\r\n') : newText;
    const count = before.split(find).length - 1;
    if (count === 0) throw new ToolError(`old_text wasn’t found in ${display}. Read the file again and copy the text exactly.`);
    if (count > 1) throw new ToolError(`old_text appears ${count} times in ${display}. Include more surrounding lines so it appears once.`);
    const after = before.replace(find, () => replacement);
    const card = el('section', { className: 'card approval' }, [
      el('h3', { text: `Change ${display}` }),
      diffView(before.replace(/\r\n/g, '\n'), after.replace(/\r\n/g, '\n')),
    ]);
    if (!(await allowed(card, 'edit', 'Allow change'))) return `The user did not allow this change to ${display}.`;
    // the file may have changed while you were deciding: don't overwrite your own edits
    if ((await bridge.readText(full)) !== before) return `${display} changed while waiting, so the edit was not made. Read it again first.`;
    await bridge.writeText(full, after);
    return `Changed ${display}.`;
  }

  async function writeFile(relative, content) {
    if (gate('edit') === 'refuse') return PLAN_REFUSAL;
    if (typeof content !== 'string') throw new ToolError('content is needed.');
    if (content.length > 200_000) throw new ToolError('That file is too big to write in one go.');
    const { full, display } = await resolveInside(relative);
    const info = await bridge.lstat(full).catch(() => null);
    if (info?.isDirectory) throw new ToolError(`${display} is a folder.`);
    const before = info ? await bridge.readText(full) : '';
    const card = el('section', { className: 'card approval' }, [
      el('h3', { text: info ? `Replace all of ${display}` : `Create ${display}` }),
      diffView(before.replace(/\r\n/g, '\n'), content),
    ]);
    if (!(await allowed(card, 'edit', info ? 'Allow replacing' : 'Allow creating'))) return `The user did not allow writing ${display}.`;
    const parts = pathParts(relative);
    if (parts.length > 1) {
      const parent = await resolveInside(parts.slice(0, -1).join('/'));
      await bridge.mkdir(parent.full);
    }
    await bridge.writeText(full, content);
    return info ? `Replaced ${display}.` : `Created ${display}.`;
  }

  async function runCommand(command) {
    if (gate('command', command ?? '') === 'refuse') return PLAN_REFUSAL;
    if (typeof command !== 'string' || !command.trim()) throw new ToolError('Say which command to run.');
    if (command.length > 2_000) throw new ToolError('That command is too long.');
    const output = el('pre', { className: 'output', text: '' });
    const card = el('section', { className: 'card approval' }, [
      el('h3', { text: 'Run a command in the project folder' }),
      el('pre', { className: 'command', text: command }),
    ]);
    if (!(await allowed(card, 'command', 'Allow running', command))) return `The user did not allow running: ${command}`;
    card.append(output);
    let text = '';
    const onOutput = (chunk) => {
      text += chunk;
      if (text.length > 200_000) text = text.slice(-100_000);
      output.textContent = text.slice(-8_000);
      output.scrollTop = output.scrollHeight;
    };
    setStatus(`Running: ${command}`);
    let running;
    try {
      running = await bridge.runCommand(command, state.folder.path, onOutput);
    } catch (error) {
      return `The command could not start: ${String(error)}`;
    }
    let timedOut = false;
    state.killCommand = () => running.kill();
    const timer = setTimeout(() => {
      timedOut = true;
      void running.kill();
    }, COMMAND_TIMEOUT_MS);
    const { code } = await running.exited;
    clearTimeout(timer);
    state.killCommand = null;
    const ending = timedOut ? 'It was stopped after 2 minutes.' : state.stopRequested ? 'You stopped it.' : `It finished with exit code ${code}.`;
    card.append(el('p', { className: 'muted small', text: ending }));
    const tail = text.length > RESULT_CHARS - 300 ? `…${text.slice(-(RESULT_CHARS - 300))}` : text;
    return `Ran: ${command}\n${ending}\nOutput:\n${tail || '(no output)'}`;
  }

  /** Carries out one tool call and returns its result as text for the model */
  async function runTool(call) {
    let args;
    try {
      args = JSON.parse(call.arguments || '{}');
    } catch {
      return 'Those tool arguments weren’t valid JSON. Try again.';
    }
    const activity = (text) => addItem(el('div', { className: 'activity', text }));
    try {
      switch (call.name) {
        case 'list_files':
          activity(`Looked in ${args.path || '.'}`);
          return await listFolder(args.path);
        case 'read_file':
          activity(`Read ${args.path}${args.start_line ? ` from line ${args.start_line}` : ''}`);
          return await readFile(args.path, args.start_line, args.end_line);
        case 'search':
          activity(`Searched for “${args.query}”`);
          return await searchProject(args.query, args.path);
        case 'edit_file':
        case 'write_file':
        case 'run_command': {
          const result =
            call.name === 'edit_file'
              ? await editFile(args.path, args.old_text, args.new_text)
              : call.name === 'write_file'
                ? await writeFile(args.path, args.content)
                : await runCommand(args.command);
          if (result === PLAN_REFUSAL) activity(call.name === 'run_command' ? 'Plan mode: no commands yet' : `Plan mode: ${args.path} left as it is`);
          return result;
        }
        default:
          return `There is no tool called ${call.name}.`;
      }
    } catch (error) {
      const message = error instanceof ToolError ? error.message : `That didn’t work: ${error instanceof Error ? error.message : String(error)}`;
      activity(message);
      return message;
    }
  }

  // ---- fitting a step into the free plan's allowance
  const stepSize = (messages) =>
    messages.reduce((sum, turn) => sum + (turn.content?.length ?? 0) + (turn.tool_calls ?? []).reduce((total, call) => total + call.arguments.length, 0), 0) +
    (state.folder?.files?.length ?? 0) + (state.folder?.name.length ?? 0);

  /**
   * At most MAX_MESSAGES (the server accepts 80): the task's first message, then the latest ones. The kept part never
   * starts with a tool result, whose request would then be missing.
   */
  function trimCount(messages) {
    if (messages.length <= MAX_MESSAGES) return messages;
    let start = messages.length - (MAX_MESSAGES - 1);
    while (start < messages.length && messages[start].role === 'tool') start++;
    return [messages[0], ...messages.slice(start)];
  }

  /** The task's messages, with older tool results and replies cut down until the step fits */
  function fitToBudget(messages) {
    const fitted = trimCount(messages).map((turn) => ({ ...turn }));
    const removed = '[Removed to save space. Use the tool again if you need this.]';
    const toolIndexes = fitted.map((turn, index) => (turn.role === 'tool' ? index : -1)).filter((index) => index >= 0);
    // oldest tool results first, keeping the latest two whole
    for (const index of toolIndexes.slice(0, -2)) {
      if (stepSize(fitted) <= STEP_BUDGET) return fitted;
      if (fitted[index].content.length > removed.length) fitted[index].content = removed;
    }
    // then Jarvis's older replies and the arguments of older edits (the files already hold the result)
    for (const turn of fitted.slice(0, -2)) {
      if (stepSize(fitted) <= STEP_BUDGET) return fitted;
      if (turn.role === 'assistant') {
        if (turn.content.length > 300) turn.content = `${turn.content.slice(0, 300)}…`;
        turn.tool_calls = turn.tool_calls?.map((call) => (call.arguments.length > 400 ? { ...call, arguments: JSON.stringify({ note: 'shortened to save space' }) } : call));
      }
    }
    // last resort: shorten the latest results too
    for (const index of toolIndexes.slice(-2)) {
      const over = stepSize(fitted) - STEP_BUDGET;
      if (over <= 0) return fitted;
      fitted[index].content = `${fitted[index].content.slice(0, Math.max(500, fitted[index].content.length - over - 100))}\n[Cut short to save space.]`;
    }
    return stepSize(fitted) <= STEP_BUDGET ? fitted : null;
  }

  // ---- the task loop
  function updateButtons() {
    sendButton.hidden = state.busy;
    stopButton.hidden = !state.busy;
    sendButton.disabled = input.disabled || !input.value.trim();
  }

  function newTask() {
    state.messages = [];
    transcript.replaceChildren();
    setStatus('');
    if (state.token) renderWelcome();
  }

  async function wait(seconds, label) {
    for (let left = seconds; left > 0; left--) {
      if (state.stopRequested) return;
      setStatus(`${label} ${left} s…`);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }

  async function runTask(text) {
    if (!state.messages.length) transcript.replaceChildren();
    addItem(el('div', { className: 'you' }, [el('p', { text })]));
    state.messages.push({ role: 'user', content: text });
    state.busy = true;
    state.stopRequested = false;
    updateButtons();
    const project = { name: state.folder.name, ...(state.folder.files ? { files: state.folder.files } : {}) };

    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        if (state.stopRequested) break;
        const messages = fitToBudget(state.messages);
        if (!messages) {
          addItem(el('p', { className: 'error', text: 'This task has grown too long for the free AI plan. Press New task and ask about a smaller part.' }));
          break;
        }
        setStatus('Jarvis is thinking…');
        state.abort = new AbortController();
        let answer;
        try {
          answer = await bridge.api('/api/code/step', { method: 'POST', body: { messages, project, mode: state.mode }, token: state.token, signal: state.abort.signal });
        } catch {
          if (state.stopRequested) break;
          addItem(el('p', { className: 'error', text: 'Jarvis’s server didn’t answer. Check your connection, then send your message again.' }));
          break;
        } finally {
          state.abort = null;
        }

        if (answer.status === 401) {
          state.token = null;
          await bridge.setSaved('token', null);
          renderSignedOut({ error: 'You were signed out. Sign in again to keep going.' });
          return;
        }
        if (answer.status === 429 && typeof answer.data?.retryAfter === 'number') {
          // the free plan's per-minute allowance: wait, then try the same step again (not counted as a step)
          await wait(answer.data.retryAfter, 'The free AI plan’s limit for this minute is used up. Continuing in');
          step--;
          continue;
        }
        if (answer.status !== 200 || !answer.data?.message) {
          addItem(el('p', { className: 'error', text: answer.data?.error ?? 'Something went wrong. Try again.' }));
          break;
        }

        const reply = answer.data.message;
        state.messages.push({ role: 'assistant', content: reply.content ?? '', tool_calls: reply.tool_calls?.length ? reply.tool_calls : undefined });
        if (reply.content?.trim()) addItem(renderReply(reply.content));
        if (!reply.tool_calls?.length) {
          // done, or Jarvis needs you; in Plan mode this is the plan, so offer to carry it out
          if (state.mode === 'plan' && reply.content?.trim()) addItem(planChoices());
          break;
        }

        for (const call of reply.tool_calls) {
          if (state.stopRequested) {
            state.messages.push({ role: 'tool', tool_call_id: call.id, content: 'The user stopped the task.' });
            continue;
          }
          setStatus('Working…');
          const result = await runTool(call);
          state.messages.push({ role: 'tool', tool_call_id: call.id, content: result });
        }
        if (step === MAX_STEPS - 1) addItem(el('p', { className: 'error', text: `Jarvis stopped after ${MAX_STEPS} steps. Send a message to keep going.` }));
      }
    } finally {
      // a task stopped in the middle leaves tool calls without results: close them so the next message works
      const last = state.messages.at(-1);
      if (last?.role === 'assistant' && last.tool_calls?.length) {
        for (const call of last.tool_calls) state.messages.push({ role: 'tool', tool_call_id: call.id, content: 'The user stopped the task.' });
      }
      if (state.stopRequested) addItem(el('p', { className: 'muted small', text: 'Stopped.' }));
      state.busy = false;
      state.stopRequested = false;
      setStatus('');
      updateButtons();
      input.focus();
    }
  }

  function stop() {
    state.stopRequested = true;
    state.abort?.abort();
    state.pendingDecision?.(false);
    if (state.killCommand) void state.killCommand();
    setStatus('Stopping…');
  }

  // ---- the mode picker
  const modeButton = $('#mode');
  const modeMenu = $('#mode-menu');

  function renderMode() {
    const info = modeInfo(state.mode);
    modeButton.replaceChildren(el('span', { text: info.label }), el('span', { className: 'chevron', text: '▾', attrs: { 'aria-hidden': 'true' } }));
    modeButton.setAttribute('aria-label', `Permission mode: ${info.label}. ${info.detail}`);
    modeButton.dataset.mode = state.mode;
  }

  async function setMode(id) {
    state.mode = modeInfo(id).id;
    renderMode();
    closeModeMenu();
    if (!state.busy) setStatus(`${modeInfo(state.mode).label}: ${modeInfo(state.mode).detail}`);
    if (state.token && !state.messages.length) renderWelcome();
    await bridge.setSaved('mode', state.mode).catch(() => undefined);
  }

  function openModeMenu() {
    modeMenu.replaceChildren(
      el('p', { className: 'menu-title', text: 'Permission mode' }),
      ...MODES.map((mode, index) =>
        el('button', { className: 'menu-item', attrs: { type: 'button', role: 'menuitemradio', 'aria-checked': String(mode.id === state.mode) }, onClick: () => void setMode(mode.id) }, [
          el('span', { className: 'menu-text' }, [el('span', { className: 'menu-label', text: mode.label }), el('span', { className: 'menu-detail', text: mode.detail })]),
          el('span', { className: 'menu-key', text: mode.id === state.mode ? '✓' : String(index + 1), attrs: { 'aria-hidden': 'true' } }),
        ]),
      ),
      el('p', { className: 'menu-foot', text: 'Every mode stays inside your folder and never opens secret files. Shift+Tab in the message box switches mode.' }),
    );
    modeMenu.hidden = false;
    modeButton.setAttribute('aria-expanded', 'true');
    modeMenu.querySelector('[aria-checked="true"]')?.focus();
  }
  function closeModeMenu() {
    modeMenu.hidden = true;
    modeButton.setAttribute('aria-expanded', 'false');
  }
  modeButton.addEventListener('click', () => (modeMenu.hidden ? openModeMenu() : closeModeMenu()));
  modeMenu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeModeMenu();
      modeButton.focus();
      return;
    }
    const number = Number(event.key);
    if (number >= 1 && number <= MODES.length) void setMode(MODES[number - 1].id).then(() => modeButton.focus());
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const items = [...modeMenu.querySelectorAll('.menu-item')];
      const index = items.indexOf(document.activeElement);
      items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
      event.preventDefault();
    }
  });
  document.addEventListener('click', (event) => {
    if (!modeMenu.hidden && !(event.target instanceof Element && event.target.closest('.mode-picker'))) closeModeMenu();
  });

  /** After a plan: carry it out (asking first, or accepting edits), or keep planning */
  function planChoices() {
    const card = el('section', { className: 'card' }, [el('h3', { text: 'Carry out this plan?' })]);
    const actions = el('div', { className: 'actions' });
    const go = (mode) => () => {
      if (state.busy) return;
      actions.replaceChildren(el('span', { className: 'allowed', text: `Carrying it out in ${modeInfo(mode).label} mode` }));
      void setMode(mode).then(() => runTask('Go ahead with the plan.'));
    };
    actions.append(
      button('Yes, ask me first', go('manual')),
      button('Yes, accept edits', go('acceptEdits'), 'button secondary'),
      button(
        'Keep planning',
        () => {
          actions.replaceChildren(el('span', { className: 'denied', text: 'Still planning. Tell Jarvis what to change in the plan.' }));
          input.focus();
        },
        'button secondary',
      ),
    );
    card.append(actions);
    return card;
  }

  // ---- wiring
  $('#composer').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || state.busy || !state.token || !state.folder) return;
    if (text.length > 4_000) {
      setStatus('That message is over 4,000 characters. Make it shorter.');
      return;
    }
    input.value = '';
    updateButtons();
    void runTask(text);
  });
  input.addEventListener('input', updateButtons);
  input.addEventListener('keydown', (event) => {
    // Shift+Tab switches to the next permission mode, as in Claude Code
    if (event.key === 'Tab' && event.shiftKey) {
      event.preventDefault();
      const index = MODES.findIndex((mode) => mode.id === state.mode);
      void setMode(MODES[(index + 1) % MODES.length].id);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $('#composer').requestSubmit();
    }
  });
  stopButton.addEventListener('click', stop);
  $('#new-task').addEventListener('click', () => {
    if (state.busy) stop();
    newTask();
  });

  async function start() {
    if (!bridge) {
      transcript.replaceChildren(el('p', { className: 'error', text: 'Jarvis Code only works inside the JarvisAI desktop app.' }));
      return;
    }
    const savedMode = await bridge.getSaved('mode').catch(() => undefined);
    if (MODES.some((mode) => mode.id === savedMode)) state.mode = savedMode;
    renderMode();
    const saved = await bridge.getSaved('token').catch(() => undefined);
    state.token = typeof saved === 'string' ? saved : null;
    await loadAccount();
  }
  void start();
})();
