// The Jarvis Code window: you pick a project folder and describe a task; Jarvis works through it a step at a time.
// Each step goes to Jarvis's server, which asks a free AI model what to do next (server/src/lib/code-agent.ts).
// Reading, listing and searching happen straight away; every edit and every command waits for you to press Allow.
// Everything shown on screen is built from text nodes, never from HTML, so nothing a model writes can become code.
//
// desktop.html, the Mac and Windows app's own window, runs this file: bridge.js reaches the folder, runs commands and
// calls the API through Tauri. (On the website, Jarvis Code works on a folder right in the chat: src/lib/code/.)
'use strict';

(() => {
  const bridge = window.JarvisBridge;
  const web = Boolean(bridge?.web);
  const canRun = typeof bridge?.runCommand === 'function';

  // ---- limits (the free AI plan allows little text per step; see MAX_STEP_CHARS on the server)
  const STEP_BUDGET = 15_000; // characters sent with each step (the server accepts up to 18,000)
  const MAX_STEPS = 40; // steps per task, so a confused model can't run forever
  const MAX_MESSAGES = 70; // messages sent with each step (the server accepts up to 80)
  const READ_LINES = 200;
  const CHANGES_SHOWN = 6; // changed files the side panel lists before "Show more"
  const RESULT_CHARS = 6_000; // the most text one tool result sends back
  const COMMAND_TIMEOUT_MS = 120_000;
  const POLL_MS = 3_000;
  const SIGN_IN_GIVE_UP_MS = 10 * 60 * 1000;
  const SKIP_FOLDERS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.expo', '.turbo', '.cache', 'target', 'vendor', 'coverage', '__pycache__', '.venv', 'venv', 'Pods', 'DerivedData', '.gradle', '.idea']);

  // ---- permission modes: how much Jarvis may do without asking. The folder limit and the secret-file block apply
  // in every mode. Shift+Tab in the message box switches to the next mode.
  const MODES = [
    { id: 'manual', label: 'Manual', detail: canRun ? 'Asks before every edit and every command.' : 'Asks before every edit.' },
    { id: 'acceptEdits', label: 'Accept edits', detail: canRun ? 'Changes files without asking. Asks before every command.' : 'Changes files without asking.' },
    // Auto is about running simple checks without asking, so it's offered only where commands run (the desktop app)
    ...(canRun ? [{ id: 'auto', label: 'Auto', detail: 'Changes files and runs simple checks (tests, builds, git status) without asking. Asks before other commands.' }] : []),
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
  // what Jarvis is told when it asks for a command in the browser, where nothing can run
  const NO_COMMANDS =
    'Commands can’t run in the browser version of Jarvis Code, so this one was not run. Don’t ask to run commands again in this task. When a command is needed (tests, a build, installing a package), finish the file changes, then tell the user exactly which command to run in their own terminal and why.';

  // ---- state
  const state = {
    token: null, // the desktop window's own sign-in; the website uses the site's sign-in cookie instead
    signedIn: false,
    email: '',
    folder: null, // { path, name, files }
    messages: [], // the task so far, in the server's format
    mode: 'manual',
    busy: false,
    stopRequested: false,
    abort: null,
    killCommand: null,
    pendingDecision: null,
    changes: new Map(), // the files changed in this task, for the side panel: path -> { added, removed, created, card, at }
    showAllChanges: false, // the side panel lists every changed file, not only the latest few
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
  /** A link to one of the site's own pages; newTab keeps this tab (and the task in it) open */
  const siteLink = (label, href, className = 'link', newTab = true) =>
    el('a', { className, text: label, attrs: { href, ...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {}) } });

  // A page that puts this one in a frame could trick you into pressing Allow, so on the website Jarvis Code only
  // works in its own tab. (The desktop window is never in a frame.)
  if (web && window.top !== window.self) {
    document.body.append(el('p', { className: 'error framed', text: 'Jarvis Code only works in its own tab. Open it from JarvisAI.' }));
    return;
  }

  // ---- the window's layout, built here so the desktop app and the website share one copy
  /** A line drawing in the text's color (built as SVG elements, never from markup) */
  function lineIcon(d, size, strokeWidth, className = '', filled = false) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    for (const [name, value] of Object.entries({ width: String(size), height: String(size), viewBox: '0 0 24 24', 'aria-hidden': 'true' })) svg.setAttribute(name, value);
    if (className) svg.setAttribute('class', className);
    const path = document.createElementNS(ns, 'path');
    const shape = { d, fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': String(strokeWidth), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    for (const [name, value] of Object.entries(shape)) path.setAttribute(name, value);
    svg.append(path);
    return svg;
  }
  // outline icons in the main app's style (Lucide shapes, 1.75 stroke)
  const ICONS = {
    brand: 'M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15',
    file: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5',
    folder: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
    search: 'M21 21l-4.34-4.34M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0z',
    info: 'M12 16v-4M12 8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
    alert: 'M12 8v4M12 16h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
    newTask: 'M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z',
    panel: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM15 3v18',
    close: 'M18 6 6 18M6 6l12 12',
    chevron: 'm6 9 6 6 6-6',
    send: 'M12 19V5M5 12l7-7 7 7',
    stop: 'M7 7h10v10H7z',
  };
  const icon = (name, size = 18, className = '') => lineIcon(ICONS[name], size, 1.75, className, name === 'stop');
  const brandIcon = () => icon('brand', 20, 'brand-icon');
  const fileIcon = () => lineIcon(ICONS.file, 16, 1.5, 'file-icon');
  // shortcut names for tooltips: ⌘ on a Mac, Ctrl elsewhere
  const MOD = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl+';

  // ---- the window's own material (app 11.1 and later, src-tauri/src/lib.rs sets __JARVIS_DESKTOP_CHROME__): on macOS
  // (vibrancy, or Liquid Glass on macOS 26) and Windows 11 (Mica) the page is see-through where it has no colour of its
  // own, so the material shows behind the project panel; the conversation stays solid. Reduce transparency or Increase
  // contrast keeps everything solid. On macOS the page also runs under the window buttons: the top bar leaves room for
  // them and moves the window when dragged. Older app versions set nothing and the window looks as before.
  const chrome = window.__JARVIS_DESKTOP_CHROME__;
  const solidQueries = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)'].map((query) => window.matchMedia(query));
  function applyChrome() {
    const root = document.documentElement;
    const material = chrome && (chrome.material === 'vibrancy' || chrome.material === 'mica') ? chrome.material : null;
    if (material && !solidQueries.some((list) => list.matches)) root.dataset.material = material;
    else delete root.dataset.material;
    if (chrome && chrome.titleBar === 'overlay' && chrome.platform === 'macos') root.dataset.titlebar = 'overlay';
  }
  applyChrome();
  if (chrome) for (const list of solidQueries) list.addEventListener('change', applyChrome);
  const windowDrag = document.documentElement.dataset.titlebar === 'overlay';

  function buildShell() {
    // the top bar: title, what Jarvis is doing, then the window's actions
    // "deep": anywhere in the bar except its buttons and links moves the window (macOS app only)
    const topbar = el('header', { className: 'topbar', attrs: windowDrag ? { 'data-tauri-drag-region': 'deep' } : {} }, [
      el('div', { className: 'title' }, [
        brandIcon(),
        el('h1', { className: 'title-text', text: 'Jarvis Code' }),
        el('span', { className: 'title-folder', attrs: { id: 'title-folder' } }),
      ]),
      el('span', { className: 'activity-pill', attrs: { id: 'activity-pill', hidden: '' } }),
      el('div', { className: 'spacer' }),
      el('div', { className: 'account', attrs: { id: 'account' } }),
      el('button', { className: 'ghost-button', attrs: { id: 'new-task', type: 'button', title: `New task (${MOD}N)`, 'aria-keyshortcuts': 'Meta+N Control+N' } }, [
        icon('newTask'),
        el('span', { className: 'ghost-label', text: 'New task' }),
      ]),
      // narrow windows only: the side panel folds into this button
      el('button', {
        className: 'panel-toggle',
        attrs: { id: 'panel-toggle', type: 'button', 'aria-controls': 'panel', 'aria-expanded': 'false', title: `Project panel (${MOD}.)`, 'aria-keyshortcuts': 'Meta+. Control+.' },
      }),
    ]);

    // the message box, pinned to the bottom of the conversation: the text, then [mode] … status … [send]
    const composerArea = el('footer', { className: 'composer-area', attrs: { id: 'composer-area' } }, [
      el('form', { className: 'composer', attrs: { id: 'composer' } }, [
        el('label', { className: 'visually-hidden', text: 'Describe a task for Jarvis Code', attrs: { for: 'task' } }),
        el('textarea', { attrs: { id: 'task', rows: '1', maxlength: '4000', disabled: '' } }),
        el('div', { className: 'composer-toolbar' }, [
          el('div', { className: 'mode-picker' }, [
            el('button', { className: 'mode-button', attrs: { id: 'mode', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: 'Permission mode (Shift+Tab to switch)' } }),
            el('div', { className: 'mode-menu', attrs: { id: 'mode-menu', role: 'menu', hidden: '' } }),
          ]),
          el('p', { className: 'status', attrs: { id: 'status', role: 'status', 'aria-live': 'polite' } }),
          el('button', { className: 'send-button', attrs: { id: 'send', type: 'submit', disabled: '', 'aria-label': 'Send', title: 'Send (Enter)' } }, [icon('send')]),
          el('button', { className: 'send-button stop', attrs: { id: 'stop', type: 'button', hidden: '', 'aria-label': 'Stop', title: 'Stop (Esc)', 'aria-keyshortcuts': 'Escape' } }, [
            icon('stop', 14),
          ]),
        ]),
      ]),
      el('p', { className: 'fineprint', text: 'Jarvis is AI and can make mistakes. Check every change before you allow it.' }),
    ]);

    const modeNote = canRun
      ? 'Every mode stays inside your folder and never opens secret files. Shift+Tab in the message box switches mode.'
      : 'Every mode stays inside your folder and never opens secret files. Shift+Tab in the message box switches mode. Commands such as tests and builds run only in the JarvisAI app for Mac and Windows; here, Jarvis tells you what to run.';
    const panel = el('aside', { className: 'panel', attrs: { id: 'panel', 'aria-label': 'Project', tabindex: '-1' } }, [
      el('div', { className: 'panel-head' }, [
        el('h2', { className: 'panel-heading', text: 'Project' }),
        el('button', { className: 'icon-button', attrs: { id: 'panel-close', type: 'button', 'aria-label': 'Close the project panel', title: 'Close (Esc)' } }, [icon('close')]),
      ]),
      el('section', { className: 'panel-section' }, [el('h3', { className: 'panel-title', text: 'Folder' }), el('div', { attrs: { id: 'panel-folder' } })]),
      el('section', { className: 'panel-section' }, [
        el('fieldset', { className: 'mode-options', attrs: { id: 'panel-modes' } }, [el('legend', { className: 'panel-title', text: 'Permission mode' })]),
        el('p', { className: 'panel-note', text: modeNote }),
      ]),
      el('section', { className: 'panel-section' }, [el('h3', { className: 'panel-title', text: 'Changed in this task' }), el('div', { attrs: { id: 'panel-changes' } })]),
    ]);

    document.body.append(
      topbar,
      el('div', { className: 'workspace' }, [
        el('div', { className: 'main-column' }, [el('main', { className: 'transcript', attrs: { id: 'transcript', 'aria-live': 'polite' } }), composerArea]),
        panel,
      ]),
      el('div', { className: 'panel-backdrop', attrs: { id: 'panel-backdrop' } }),
    );
  }
  buildShell();

  const transcript = $('#transcript');
  const statusLine = $('#status');
  const input = $('#task');
  const sendButton = $('#send');
  const stopButton = $('#stop');
  const panel = $('#panel');
  const panelToggle = $('#panel-toggle');

  // the message box floats over the end of the conversation: keep that much room below the last message
  const mainColumn = $('.main-column');
  const composerArea = $('#composer-area');
  const fitComposerSpace = () => mainColumn.style.setProperty('--composer-space', `${composerArea.offsetHeight}px`);
  if (typeof ResizeObserver === 'function') new ResizeObserver(fitComposerSpace).observe(composerArea);
  fitComposerSpace();
  /** The message box grows with its text, up to 200px, then scrolls */
  function fitInput() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 200)}px`;
  }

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

  // ---- signing in. The desktop window signs in through the main JarvisAI window, where you're already signed in;
  // the website's page uses the sign-in you already have on the site.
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
    if (!web && !state.token) return renderSignedOut();
    setStatus('Checking your JarvisAI sign-in…');
    let me = null;
    try {
      me = await bridge.api('/api/me', { token: state.token });
    } catch {
      // no answer at all: handled below
    }
    setStatus('');
    if (me?.status === 401) {
      state.signedIn = false;
      if (web) return renderWebSignedOut({ signedOut: true });
      state.token = null;
      await bridge.setSaved('token', null);
      return renderSignedOut({ error: 'You were signed out. Sign in again to keep going.' });
    }
    if (me?.status !== 200) {
      state.signedIn = false;
      if (web) return renderWebSignedOut({ error: typeof me?.data?.error === 'string' ? me.data.error : '' });
      return renderSignedOut({ error: 'Jarvis’s server didn’t answer. Check your connection and try again.' });
    }
    state.signedIn = true;
    state.email = typeof me.data?.email === 'string' ? me.data.email : '';
    renderHeader();
    // a fresh start: anything from before a sign-out no longer matches the screen
    newTask();
  }

  async function signOut() {
    signInRun++;
    if (state.token) await bridge.api('/api/me/sign-out', { method: 'POST', token: state.token }).catch(() => null);
    state.token = null;
    state.signedIn = false;
    state.email = '';
    await bridge.setSaved('token', null);
    newTask();
    renderSignedOut();
  }

  // ---- the header, the side panel and the empty states
  function renderHeader() {
    const account = $('#account');
    account.replaceChildren();
    if (state.signedIn) {
      account.append(el('span', { className: 'muted email', text: state.email, attrs: { title: state.email } }));
      // on the website you sign out from JarvisAI itself; this tab only borrows that sign-in
      account.append(web ? siteLink('Open JarvisAI', '/', 'ghost-button') : button('Sign out', () => void signOut(), 'ghost-button'));
    }
    $('#title-folder').textContent = state.signedIn && state.folder ? state.folder.name : '';
    $('#new-task').disabled = !state.signedIn;
    const ready = Boolean(state.signedIn && state.folder);
    input.disabled = !ready;
    input.placeholder = !state.signedIn ? 'Sign in first' : !state.folder ? 'Open a project folder first' : 'Describe what to change, for example “Add a dark mode toggle to the settings page”';
    renderPanelFolder();
    renderPanelToggle();
    updateButtons();
  }

  function renderPanelFolder() {
    const box = $('#panel-folder');
    box.replaceChildren();
    if (!state.signedIn) {
      box.append(el('p', { className: 'muted small', text: 'Sign in first.' }));
      return;
    }
    if (!state.folder) {
      box.append(el('p', { className: 'muted small', text: 'No folder open yet.' }), button('Open a project folder', () => void chooseFolder(), 'button small'));
      return;
    }
    box.append(el('p', { className: 'folder-name', text: state.folder.name }));
    // the browser never tells a page where a folder is on your computer, only its name
    if (web) box.append(el('p', { className: 'muted small', text: 'Reloading this page closes the folder, so you’d pick it again.' }));
    else box.append(el('p', { className: 'folder-path', text: state.folder.path, attrs: { title: state.folder.path } }));
    box.append(button('Change folder', () => void chooseFolder(), 'button small secondary'));
  }

  function renderPanelToggle() {
    const count = state.changes.size;
    // (replaceChildren would show a null as the text "null", so the count is left out rather than passed as null)
    panelToggle.replaceChildren(
      icon('panel'),
      ...(count ? [el('span', { className: 'panel-toggle-count', text: `${count} changed` })] : []),
      el('span', { className: 'visually-hidden', text: `${state.folder?.name ?? 'Project'} (folder, mode and changes)` }),
    );
  }

  const MORE = Symbol('the Show more button'); // where focus was, while the list is rebuilt
  const grouped = (count) => count.toLocaleString('en-US'); // 2355 -> "2,355"

  function renderChanges() {
    const box = $('#panel-changes');
    const focused = box.contains(document.activeElement) ? document.activeElement : null;
    const focusedPath = focused?.classList.contains('changes-more') ? MORE : (focused?.dataset.path ?? null);
    box.replaceChildren();
    renderPanelToggle();
    if (!state.changes.size) {
      box.append(el('p', { className: 'muted small', text: 'No changes yet.' }));
      return;
    }
    let added = 0;
    let removed = 0;
    for (const change of state.changes.values()) {
      added += change.added;
      removed += change.removed;
    }
    // the latest change first; past a few files, the rest wait behind "Show more"
    const latest = [...state.changes].reverse();
    const shown = state.showAllChanges ? latest : latest.slice(0, CHANGES_SHOWN);
    const list = el('ul', { className: 'changes' });
    for (const [path, change] of shown) {
      const lines = (count) => `${grouped(count)} ${count === 1 ? 'line' : 'lines'}`;
      const label = `${path}: ${change.created ? 'new file, ' : ''}${lines(change.added)} added, ${lines(change.removed)} removed. Show the change.`;
      const time = new Date(change.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      // the file's name first, then the folder it's in (muted): enough to tell two index.ts files apart. The full
      // path is in the tooltip and the label read aloud.
      const slash = path.lastIndexOf('/');
      const parent = slash > 0 ? path.slice(0, slash).split('/').pop() : '';
      list.append(
        el('li', {}, [
          el('button', { className: 'change-row', attrs: { type: 'button', title: `${path}\nChanged at ${time}`, 'aria-label': label, 'data-path': path }, onClick: () => showChange(change) }, [
            fileIcon(),
            el('span', { className: 'change-path' }, [
              el('span', { className: 'change-name', text: path.slice(slash + 1) }),
              parent ? el('span', { className: 'change-dir', text: parent }) : null,
            ]),
            change.created ? el('span', { className: 'new-tag', text: 'new' }) : null,
            // a zero count is muted, so the eye goes to what changed
            el('span', { className: `change-count added${change.added ? '' : ' zero'}`, text: `+${grouped(change.added)}` }),
            el('span', { className: `change-count removed${change.removed ? '' : ' zero'}`, text: `−${grouped(change.removed)}` }),
          ]),
        ]),
      );
    }
    box.append(list);
    if (latest.length > CHANGES_SHOWN) {
      const label = state.showAllChanges ? 'Show fewer' : `Show ${grouped(latest.length - CHANGES_SHOWN)} more`;
      box.append(
        button(
          label,
          () => {
            state.showAllChanges = !state.showAllChanges;
            renderChanges();
          },
          'link changes-more',
        ),
      );
    }
    const files = state.changes.size;
    box.append(el('p', { className: 'changes-total', text: `${grouped(files)} ${files === 1 ? 'file' : 'files'} · +${grouped(added)} −${grouped(removed)}` }));
    // the list is rebuilt as Jarvis works: keep keyboard focus where it was
    // (a row that moved behind "Show more" hands focus to that button)
    if (focusedPath === MORE) box.querySelector('.changes-more')?.focus();
    else if (focusedPath) ([...box.querySelectorAll('.change-row')].find((row) => row.dataset.path === focusedPath) ?? box.querySelector('.changes-more'))?.focus();
  }

  /** Scrolls the conversation to the latest card that changed this file, and marks it for a moment */
  function showChange(change) {
    const card = change.card;
    if (!card?.isConnected) return;
    if (!wideWindow.matches) setPanelOpen(false);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    card.setAttribute('tabindex', '-1');
    card.focus({ preventScroll: true });
    card.classList.remove('flash');
    void card.offsetWidth; // restarts the highlight when the same card is shown twice in a row
    card.classList.add('flash');
    card.addEventListener('animationend', () => card.classList.remove('flash'), { once: true });
  }

  /** Adds one edit to the panel's list (each edit's own lines, the way its card shows them) */
  function recordChange(path, oldText, newText, created, card) {
    const { added, removed } = lineDiff(oldText, newText);
    const change = state.changes.get(path) ?? { added: 0, removed: 0, created, card };
    change.added += added;
    change.removed += removed;
    change.card = card;
    change.at = Date.now();
    // moved to the end, so the list (latest first) shows this file at the top
    state.changes.delete(path);
    state.changes.set(path, change);
    renderChanges();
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

  /** The website's version: this tab uses the JarvisAI sign-in you already have on the site */
  function renderWebSignedOut({ signedOut = false, error = '' } = {}) {
    renderHeader();
    const card = el(
      'section',
      { className: 'card center' },
      signedOut
        ? [
            el('h2', { text: 'Sign in to JarvisAI first' }),
            el('p', { className: 'muted', text: 'Jarvis Code uses your JarvisAI account. Sign in on JarvisAI, then come back to this tab and press Try again.' }),
          ]
        : [
            el('h2', { text: 'Jarvis’s server didn’t answer' }),
            el('p', { className: 'muted', text: error || 'Check your connection, then press Try again.' }),
          ],
    );
    const actions = el('div', { className: 'actions center' }, [button('Try again', () => void loadAccount())]);
    if (signedOut) actions.append(siteLink('Open JarvisAI', '/', 'button secondary'));
    card.append(actions);
    transcript.replaceChildren(card);
  }

  function renderWelcome() {
    if (state.messages.length) return;
    const card = el('section', { className: 'card center' });
    if (!state.folder) {
      const intro = web
        ? 'Jarvis Code reads and edits files only inside the folder you pick, and your browser asks you to allow editing first. The mode sets how much Jarvis asks before changing anything. Secret files such as .env and keys are always off limits.'
        : 'Jarvis Code reads and edits files only inside the folder you pick. The mode button below sets how much it asks first. Secret files such as .env and keys are always off limits.';
      card.append(el('h2', { text: 'Open a project folder' }), el('p', { className: 'muted', text: intro }), button('Open a project folder', () => void chooseFolder()));
    } else {
      card.append(
        el('h2', { text: `Working in ${state.folder.name}` }),
        el('p', { className: 'muted', text: `Describe what you want done. Jarvis looks through your files on its own. ${modeInfo(state.mode).label} mode: ${modeInfo(state.mode).detail}` }),
        el('p', { className: 'muted small', text: 'Jarvis Code runs on free AI models, which allow only a little text a minute. Expect a short wait between steps, and keep tasks small.' }),
      );
    }
    transcript.replaceChildren(card);
  }

  /** No bridge: a browser that can't let a page edit a folder (website), or the desktop page opened outside the app */
  function showUnavailable() {
    document.body.classList.add('unavailable');
    const onWebsite = document.documentElement.dataset.entry === 'web';
    const card = el(
      'section',
      { className: 'card center' },
      onWebsite
        ? [
            el('h2', { text: 'This browser can’t open a project folder' }),
            el('p', { className: 'muted', text: 'Opening a project folder works in Chrome or Edge on a computer, and in the JarvisAI app for Mac and Windows.' }),
            siteLink('Back to JarvisAI', '/', 'button', false),
          ]
        : [el('p', { className: 'error', text: 'Jarvis Code only works inside the JarvisAI desktop app.' })],
    );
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
      setStatus(`The folder couldn’t be opened: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    if (!picked) return;
    state.folder = { path: picked.path, name: picked.name, files: '' };
    // the folder dialog starts there next time (a browser remembers that on its own)
    if (!web) await bridge.setSaved('lastFolder', picked.path).catch(() => undefined);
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
    let checking = true;
    for (const part of parts) {
      current = await bridge.join(current, part);
      // once a part doesn't exist (yet), nothing after it can be a link: the rest is only joined on
      if (!checking) continue;
      let info = null;
      try {
        info = await bridge.lstat(current);
      } catch {
        checking = false;
        continue;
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
        renderActivityPill();
        actions.replaceChildren(el('span', { className: allowed ? 'allowed' : 'denied', text: allowed ? 'Allowed' : 'Not allowed' }));
        card.classList.add('decided');
        resolve(allowed);
      };
      const allow = button(allowLabel, () => decide(true));
      actions.append(allow, button('Don’t allow', () => decide(false), 'button secondary'));
      card.append(actions);
      state.pendingDecision = decide;
      renderActivityPill();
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

  /** A text's lines, without the empty "line" after a final newline */
  function linesOf(text) {
    if (!text) return [];
    const lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  /** Two versions' lines, with the lines both share at the start (head) and end (tail) set aside */
  function lineDiff(oldText, newText) {
    const oldLines = linesOf(oldText);
    const newLines = linesOf(newText);
    let head = 0;
    while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) head++;
    let tail = 0;
    while (tail < oldLines.length - head && tail < newLines.length - head && oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]) tail++;
    return { oldLines, newLines, head, tail, removed: oldLines.length - head - tail, added: newLines.length - head - tail };
  }

  function diffView(oldText, newText) {
    const view = el('div', { className: 'diff' });
    // the shared lines are trimmed, so the change itself stands out
    const { oldLines, newLines, head, tail, removed, added } = lineDiff(oldText, newText);
    const context = (line) => view.append(el('div', { className: 'line same', text: `  ${line}` }));
    oldLines.slice(Math.max(0, head - 2), head).forEach(context);
    oldLines.slice(head, oldLines.length - tail).slice(0, 300).forEach((line) => view.append(el('div', { className: 'line removed', text: `− ${line}` })));
    newLines.slice(head, newLines.length - tail).slice(0, 300).forEach((line) => view.append(el('div', { className: 'line added', text: `+ ${line}` })));
    oldLines.slice(oldLines.length - tail, oldLines.length - tail + 2).forEach(context);
    if (!removed && !added) {
      const note = !newText ? '(an empty file)' : oldText === newText ? '(no change)' : '(only the line endings or the final newline change)';
      view.append(el('div', { className: 'line same', text: `  ${note}` }));
    }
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
    const shownBefore = before.replace(/\r\n/g, '\n');
    const shownAfter = after.replace(/\r\n/g, '\n');
    const card = el('section', { className: 'card approval' }, [el('h3', { text: `Change ${display}` }), diffView(shownBefore, shownAfter)]);
    if (!(await allowed(card, 'edit', 'Allow change'))) return `The user did not allow this change to ${display}.`;
    // the file may have changed while you were deciding: don't overwrite your own edits
    if ((await bridge.readText(full)) !== before) return `${display} changed while waiting, so the edit was not made. Read it again first.`;
    await bridge.writeText(full, after);
    recordChange(display, shownBefore, shownAfter, false, card);
    return `Changed ${display}.`;
  }

  async function writeFile(relative, content) {
    if (gate('edit') === 'refuse') return PLAN_REFUSAL;
    if (typeof content !== 'string') throw new ToolError('content is needed.');
    if (content.length > 200_000) throw new ToolError('That file is too big to write in one go.');
    const { full, display } = await resolveInside(relative);
    const info = await bridge.lstat(full).catch(() => null);
    if (info?.isDirectory) throw new ToolError(`${display} is a folder.`);
    const before = info ? (await bridge.readText(full)).replace(/\r\n/g, '\n') : '';
    const shownAfter = content.replace(/\r\n/g, '\n');
    const card = el('section', { className: 'card approval' }, [el('h3', { text: info ? `Replace all of ${display}` : `Create ${display}` }), diffView(before, shownAfter)]);
    if (!(await allowed(card, 'edit', info ? 'Allow replacing' : 'Allow creating'))) return `The user did not allow writing ${display}.`;
    const parts = pathParts(relative);
    if (parts.length > 1) {
      const parent = await resolveInside(parts.slice(0, -1).join('/'));
      await bridge.mkdir(parent.full);
    }
    await bridge.writeText(full, content);
    recordChange(display, before, shownAfter, !info, card);
    return info ? `Replaced ${display}.` : `Created ${display}.`;
  }

  async function runCommand(command) {
    if (!canRun) return NO_COMMANDS;
    if (gate('command', command ?? '') === 'refuse') return PLAN_REFUSAL;
    if (typeof command !== 'string' || !command.trim()) throw new ToolError('Say which command to run.');
    if (command.length > 2_000) throw new ToolError('That command is too long.');
    const output = el('pre', { className: 'output', text: '' });
    const card = el('section', { className: 'card approval' }, [el('h3', { text: 'Run a command in the project folder' }), el('pre', { className: 'command', text: command })]);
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
    // one tool row: a small icon for the kind of step, then what was done
    const activity = (text, kind = 'info') =>
      addItem(el('div', { className: `activity ${kind}` }, [icon(kind, 14, 'activity-icon'), el('span', { className: 'activity-text', text })]));
    try {
      switch (call.name) {
        case 'list_files':
          activity(`Looked in ${args.path || '.'}`, 'folder');
          return await listFolder(args.path);
        case 'read_file':
          activity(`Read ${args.path}${args.start_line ? ` from line ${args.start_line}` : ''}`, 'file');
          return await readFile(args.path, args.start_line, args.end_line);
        case 'search':
          activity(`Searched for “${args.query}”`, 'search');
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
          if (result === NO_COMMANDS) activity(`Didn’t run “${String(args.command ?? '').slice(0, 200)}”: commands run only in the JarvisAI app for Mac and Windows`);
          return result;
        }
        default:
          return `There is no tool called ${call.name}.`;
      }
    } catch (error) {
      const message = error instanceof ToolError ? error.message : `That didn’t work: ${error instanceof Error ? error.message : String(error)}`;
      activity(message, 'alert');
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
    renderActivityPill();
  }

  /** The top bar's status pill: shown while Jarvis works, and "Needs you" while a change waits for Allow */
  function renderActivityPill() {
    const pill = $('#activity-pill');
    const needsYou = Boolean(state.pendingDecision);
    pill.hidden = !state.busy && !needsYou;
    pill.dataset.state = needsYou ? 'needs-you' : 'working';
    pill.replaceChildren(el('span', { className: 'dot', attrs: { 'aria-hidden': 'true' } }), el('span', { text: needsYou ? 'Needs you' : 'Working' }));
  }

  function newTask() {
    state.messages = [];
    state.changes.clear();
    state.showAllChanges = false;
    renderChanges();
    transcript.replaceChildren();
    setStatus('');
    if (state.signedIn) renderWelcome();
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
          state.signedIn = false;
          if (web) {
            renderWebSignedOut({ signedOut: true });
          } else {
            state.token = null;
            await bridge.setSaved('token', null);
            renderSignedOut({ error: 'You were signed out. Sign in again to keep going.' });
          }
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

  // ---- the permission mode: the compact button by the message box, and the same choice in the side panel
  const modeButton = $('#mode');
  const modeMenu = $('#mode-menu');

  function buildModeOptions() {
    const box = $('#panel-modes');
    for (const mode of MODES) {
      const radio = el('input', { attrs: { type: 'radio', name: 'mode', value: mode.id } });
      radio.addEventListener('change', () => {
        if (radio.checked) void setMode(mode.id);
      });
      box.append(
        el('label', { className: 'mode-option', attrs: { 'data-mode': mode.id } }, [
          radio,
          el('span', { className: 'mode-option-text' }, [el('span', { className: 'mode-option-label', text: mode.label }), el('span', { className: 'mode-option-detail', text: mode.detail })]),
        ]),
      );
    }
  }

  function renderMode() {
    const info = modeInfo(state.mode);
    modeButton.replaceChildren(el('span', { text: info.label }), icon('chevron', 14, 'chevron'));
    modeButton.setAttribute('aria-label', `Permission mode: ${info.label}. ${info.detail}`);
    modeButton.dataset.mode = state.mode;
    for (const option of document.querySelectorAll('.mode-option')) {
      const checked = option.dataset.mode === state.mode;
      option.classList.toggle('checked', checked);
      option.querySelector('input').checked = checked;
    }
  }

  async function setMode(id) {
    state.mode = modeInfo(id).id;
    renderMode();
    closeModeMenu();
    if (!state.busy) setStatus(`${modeInfo(state.mode).label}: ${modeInfo(state.mode).detail}`);
    if (state.signedIn && !state.messages.length) renderWelcome();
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
      event.stopPropagation();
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

  // ---- the side panel: a column on wide windows; on narrow ones, a sheet that the top bar's folder button opens
  const wideWindow = window.matchMedia('(min-width: 900px)');
  function setPanelOpen(open) {
    const sheet = open && !wideWindow.matches;
    document.body.classList.toggle('panel-open', sheet);
    panelToggle.setAttribute('aria-expanded', String(sheet));
    // while the sheet is open, the rest of the window is out of reach for Tab and screen readers
    for (const part of [$('.topbar'), $('.main-column')]) part.inert = sheet;
    if (sheet) panel.focus();
  }
  function closePanelSheet() {
    if (!document.body.classList.contains('panel-open')) return;
    setPanelOpen(false);
    panelToggle.focus();
  }
  panelToggle.addEventListener('click', () => setPanelOpen(true));
  $('#panel-close').addEventListener('click', closePanelSheet);
  $('#panel-backdrop').addEventListener('click', closePanelSheet);
  // window shortcuts: Esc closes the sheet or menu, otherwise stops Jarvis; ⌘N / Ctrl+N new task; ⌘. / Ctrl+. the panel
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (document.body.classList.contains('panel-open')) closePanelSheet();
      else if (!modeMenu.hidden) closeModeMenu();
      else if (state.busy && !event.isComposing) stop();
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    if (event.key.toLowerCase() === 'n') {
      event.preventDefault();
      startNewTask();
    } else if (event.key === '.' && !wideWindow.matches && !document.body.classList.contains('unavailable')) {
      event.preventDefault();
      if (document.body.classList.contains('panel-open')) closePanelSheet();
      else setPanelOpen(true);
    }
  });
  // grown wide: the panel is a column again, so the sheet (and the inert window behind it) goes away
  wideWindow.addEventListener('change', (event) => {
    if (event.matches) setPanelOpen(false);
  });

  // ---- wiring
  $('#composer').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || state.busy || !state.signedIn || !state.folder) return;
    if (text.length > 4_000) {
      setStatus('That message is over 4,000 characters. Make it shorter.');
      return;
    }
    input.value = '';
    fitInput();
    updateButtons();
    void runTask(text);
  });
  input.addEventListener('input', () => {
    fitInput();
    updateButtons();
  });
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
  function startNewTask() {
    if (!state.signedIn) return;
    if (state.busy) stop();
    newTask();
  }
  $('#new-task').addEventListener('click', startNewTask);
  // closing the tab or window in the middle of a task: ask first (the files already changed stay changed)
  window.addEventListener('beforeunload', (event) => {
    if (!state.busy) return;
    event.preventDefault();
    event.returnValue = '';
  });

  async function start() {
    if (!bridge) {
      showUnavailable();
      return;
    }
    buildModeOptions();
    const savedMode = await bridge.getSaved('mode').catch(() => undefined);
    if (MODES.some((mode) => mode.id === savedMode)) state.mode = savedMode;
    renderMode();
    renderHeader();
    renderChanges();
    if (!web) {
      const saved = await bridge.getSaved('token').catch(() => undefined);
      state.token = typeof saved === 'string' ? saved : null;
    }
    await loadAccount();
  }
  void start();
})();
