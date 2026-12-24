#!/usr/bin/env node
// Jarvis in your terminal. Jarvis Chat is a chat; Jarvis Code works on the folder you start it in, asking first as
// your mode says (Shift+Tab). Signing in works like the desktop app: you press Connect in your browser, and this
// program gets its own session. No dependencies: only Node.js 18.17 or newer.
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { basename, join } from 'node:path';
import { argv, cwd, env, exit, stderr, stdin, stdout } from 'node:process';

import { CodeSession, MODES, modeInfo } from '../lib/agent.js';
import { commandPrompt, findCommand, parseCommandLine } from '../lib/commands.js';
import { MODELS, modelLabel } from '../lib/models.js';
import { amber, AnswerWriter, bold, COMMANDS, dim, header, mint, plain, red, shortPath, spinner, Terminal } from '../lib/tui.js';

const VERSION = '11.1.2';
// where the sign-in page and the API live (JARVIS_SITE and JARVIS_API point a test copy elsewhere)
const SITE = (env.JARVIS_SITE || 'https://jarvisai.expo.app').replace(/\/+$/, '');
const API = (env.JARVIS_API || SITE).replace(/\/+$/, '');
const CONFIG_DIR =
  platform() === 'win32'
    ? join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'jarvisai')
    : join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'jarvisai');
const SESSION_FILE = join(CONFIG_DIR, 'session.json');
const SETTINGS_FILE = join(CONFIG_DIR, 'settings.json');

// the server's limits for one chat request (server/src/lib/ai.ts)
const MAX_TURNS = 14;
const MAX_MESSAGE = 4_000;
const MAX_TOTAL = 34_000;
const MAX_PIPED = 20_000;

class CliError extends Error {}

function fail(message) {
  stderr.write(`${red('Error:')} ${message}\n`);
  exit(1);
}

// ---- files in your settings folder (only you can read them)
async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function writeJson(file, value) {
  await mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(value, null, 2), { mode: 0o600 });
  await chmod(file, 0o600).catch(() => undefined);
}

async function loadSession() {
  const saved = await readJson(SESSION_FILE);
  return typeof saved?.token === 'string' ? saved : null;
}

/** Your mode, model and the folders you let Jarvis Code work in */
async function loadSettings() {
  const saved = (await readJson(SETTINGS_FILE)) ?? {};
  return {
    permission: MODES.some((mode) => mode.id === saved.permission) ? saved.permission : 'manual',
    model: MODELS.some((model) => model.id && model.id === saved.model) ? saved.model : undefined,
    trusted: Array.isArray(saved.trusted) ? saved.trusted.filter((path) => typeof path === 'string') : [],
  };
}

// ---- talking to Jarvis's server
function api(path, { method = 'GET', body, token, signal } = {}) {
  const headers = { Accept: 'application/json', 'User-Agent': `jarvisai-code/${VERSION}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
}

async function readError(response) {
  const data = await response.json().catch(() => null);
  if (response.status === 401) return 'You’re not signed in. Run: jarvis login';
  if (typeof data?.error === 'string') return data.error;
  return `Jarvis’s server answered ${response.status}. Try again in a moment.`;
}

async function requireSession() {
  const session = await loadSession();
  if (!session) throw new CliError('You’re not signed in. Run: jarvis login');
  return session;
}

// ---- signing in
// the same short code the browser page shows (src/lib/desktop-signin.ts)
function pairingCode(challenge) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let value = 0;
  for (const char of challenge.slice(0, 8)) value = (value * 64 + Math.max(0, alphabet.indexOf(char))) % 100_000_000;
  const digits = String(value).padStart(8, '0');
  return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

function openBrowser(url) {
  if (env.JARVIS_NO_BROWSER) return;
  const [command, args] =
    platform() === 'darwin' ? ['open', [url]] : platform() === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  try {
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => undefined).unref();
  } catch {
    // the address is printed too
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function login() {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const url = `${SITE}/connect-desktop?challenge=${challenge}&app=cli`;
  stdout.write(`\nSigning in to JarvisAI. Your browser is opening a page; check that it shows this code:\n\n    ${bold(pairingCode(challenge))}\n\n`);
  stdout.write(`Sign in there if you need to, then press ${bold('Connect')}.\n${dim(`If no browser opened, go to: ${url}`)}\n\n`);
  openBrowser(url);

  const giveUpAt = Date.now() + 10 * 60 * 1000;
  while (Date.now() < giveUpAt) {
    await sleep(3_000);
    let response;
    try {
      response = await api('/api/auth/desktop-signin/poll', { method: 'POST', body: { verifier, token: true } });
    } catch {
      continue; // a dropped connection: keep waiting
    }
    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === 'done' && typeof data.token === 'string') {
      const me = await api('/api/me', { token: data.token });
      const user = me.ok ? await me.json() : {};
      await writeJson(SESSION_FILE, { token: data.token, email: user.email ?? '' });
      stdout.write(`Signed in as ${bold(user.email ?? 'your account')}. Run ${mint('jarvis')} to start.\n`);
      return;
    }
  }
  throw new CliError('That took too long, so it was stopped. Run jarvis login to try again.');
}

async function logout() {
  const session = await loadSession();
  if (!session) {
    stdout.write('You weren’t signed in.\n');
    return;
  }
  await api('/api/me/sign-out', { method: 'POST', token: session.token }).catch(() => null);
  await rm(SESSION_FILE, { force: true });
  stdout.write('Signed out of Jarvis in this terminal. The app and your other devices stay signed in.\n');
}

async function whoami() {
  const session = await requireSession();
  const response = await api('/api/me', { token: session.token });
  if (!response.ok) throw new CliError(await readError(response));
  const user = await response.json();
  stdout.write(`Signed in as ${bold(user.email)}${user.name ? ` (${user.name})` : ''}.\n`);
}

async function readUsage(session) {
  const response = await api('/api/usage', { token: session.token });
  if (!response.ok) throw new CliError(await readError(response));
  const { used, cap, resetsAt } = await response.json();
  return { percent: cap ? Math.min(100, Math.round((used / cap) * 100)) : 0, resetsAt };
}

async function usage() {
  const { percent, resetsAt } = await readUsage(await requireSession());
  const reset = resetsAt ? ` It resets at ${new Date(resetsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '';
  stdout.write(`You’ve used ${percent}% of your 5-hour Jarvis limit.${reset}\n`);
}

// ---- chatting
/** The latest turns that fit the server's limits, ending with your message */
function fitHistory(turns) {
  const fitted = turns.slice(-MAX_TURNS);
  while (fitted.length > 1 && (fitted[0].role !== 'user' || size(fitted) > MAX_TOTAL)) fitted.shift();
  return fitted;
}
const size = (turns) => turns.reduce((sum, turn) => sum + turn.content.length + (turn.attachments ?? []).reduce((total, item) => total + item.text.length, 0), 0);

/** Sends the chat; onText gets Jarvis's answer as it arrives. Resolves with the whole answer. */
async function ask(session, turns, { mode, model, signal, onText }) {
  const response = await api('/api/chat', {
    method: 'POST',
    token: session.token,
    signal,
    body: { messages: fitHistory(turns), stream: true, ...(mode === 'code' ? { mode: 'code' } : {}), ...(model ? { model } : {}) },
  });
  if (!response.ok || !response.body) throw new CliError(await readError(response));

  const decoder = new TextDecoder();
  let buffer = '';
  let answer = '';
  let failure = null;
  let finished = false;
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      if (event.t === 'c' && typeof event.v === 'string') {
        answer += event.v;
        onText(event.v);
      } else if (event.t === 'error') failure = typeof event.message === 'string' ? event.message : 'Jarvis couldn’t finish this reply.';
      else if (event.t === 'done') finished = true;
    }
  }
  if (failure) throw new CliError(failure);
  if (!finished || !answer.trim()) throw new CliError('Jarvis didn’t send an answer. Try again.');
  return answer;
}

/** Saves the chat to your account, so it's also in the app's chat list (Chat or Code) */
async function saveChat(session, chat) {
  if (!chat.turns.length) return true;
  const first = chat.turns.find((turn) => turn.role === 'user')?.content.replace(/\s+/g, ' ').trim() ?? 'Terminal chat';
  const response = await api(`/api/conversations/${chat.id}`, {
    method: 'PUT',
    token: session.token,
    body: {
      title: first.length > 60 ? `${first.slice(0, 60)}…` : first,
      createdAt: chat.createdAt,
      updatedAt: new Date().toISOString(),
      projectId: null,
      mode: chat.mode,
      messages: chat.turns.map((turn) => ({
        role: turn.role,
        content: turn.content,
        ...(turn.attachments?.length ? { attachments: turn.attachments.map(({ kind, name, mimeType }) => ({ kind, name, mimeType })) } : {}),
      })),
    },
  });
  return response.ok;
}

const newChat = (mode) => ({ id: randomUUID(), createdAt: new Date().toISOString(), mode, turns: [] });

async function readPiped() {
  if (stdin.isTTY) return '';
  let text = '';
  for await (const chunk of stdin) text += chunk;
  return text;
}

/** One question, one answer, then exit (for scripts and pipes). With --code, Jarvis answers as a coding helper. */
async function once(question, { workspace, model }) {
  const session = await requireSession();
  const piped = await readPiped();
  if (!question.trim() && !piped.trim()) throw new CliError('Nothing to ask. Type a question, or run jarvis on its own to chat.');
  if (question.length > MAX_MESSAGE) throw new CliError(`Your question is over ${MAX_MESSAGE.toLocaleString()} characters.`);
  if (piped.length > MAX_PIPED) throw new CliError(`The piped text is over ${MAX_PIPED.toLocaleString()} characters. Send a smaller part.`);
  const turn = {
    role: 'user',
    content: question.trim() || 'Here is some text.',
    ...(piped.trim() ? { attachments: [{ kind: 'text', name: 'piped input', mimeType: 'text/plain', text: piped }] } : {}),
  };
  const chat = newChat(workspace);
  chat.turns.push(turn);
  const controller = new AbortController();
  process.once('SIGINT', () => {
    controller.abort();
    stderr.write('\nStopped.\n');
    exit(130);
  });
  // on your screen, nothing in the answer can move the cursor or hide text; in a file or a pipe it's kept as it came
  const onText = (text) => stdout.write(stdout.isTTY ? plain(text.replaceAll('\r', '')) : text);
  const answer = await ask(session, chat.turns, { mode: workspace, model, signal: controller.signal, onText });
  if (!answer.endsWith('\n')) stdout.write('\n');
  chat.turns.push({ role: 'assistant', content: answer });
  await saveChat(session, chat).catch(() => false);
}

// ---- the interactive terminal
const HELP_TEXT = () =>
  [
    bold('Commands'),
    ...COMMANDS.map(([name, description, command]) => `  ${mint(`${name}${command.args ? ` ${command.args}` : ''}`.padEnd(24))}${description}`),
    '',
    bold('Keys'),
    `  ${mint('Shift+Tab'.padEnd(12))}switch modes: Manual, Accept edits, Auto, Plan (in Jarvis Chat: start Jarvis Code)`,
    `  ${mint('Ctrl+C'.padEnd(12))}stop a reply; on an empty box, quit`,
    `  ${mint('Esc'.padEnd(12))}stop a reply, or clear what you typed`,
    `  ${mint('↑ ↓'.padEnd(12))}messages you sent before, or choose in a menu`,
    `  ${mint('\\ + Enter'.padEnd(12))}a new line in your message (pasting several lines works too)`,
    `  ${mint('Tab'.padEnd(12))}finish a / command`,
    '',
  ].join('\n');

async function interactive(start) {
  if (!stdout.isTTY) throw new CliError('Run jarvis in a terminal window, or ask one question: jarvis "your question"');
  const session = await requireSession();
  const settings = await loadSettings();
  const root = realpathSync.native(cwd()); // the same spelling the file checks get, letter case included
  const state = {
    workspace: 'chat',
    permission: settings.permission,
    model: start.model ?? settings.model,
    chat: newChat('chat'),
    codeChat: newChat('code'),
    usage: '',
  };
  const saveSettings = () => writeJson(SETTINGS_FILE, { permission: state.permission, model: state.model, trusted: settings.trusted }).catch(() => undefined);

  const ui = new Terminal();
  const code = new CodeSession({
    root,
    api: async (path, options) => {
      const response = await api(path, { ...options, token: session.token });
      return { status: response.status, data: await response.json().catch(() => null) };
    },
    ui,
    getMode: () => state.permission,
    setMode: (mode) => {
      state.permission = mode;
      void saveSettings();
    },
  });

  const refreshUsage = () =>
    readUsage(session)
      .then(({ percent }) => {
        state.usage = `${percent}% of 5h used`;
      })
      .catch(() => undefined);

  const headerLine = () =>
    state.workspace === 'code'
      ? `Jarvis Code · ${modeInfo(state.permission).label} mode`
      : `Jarvis Chat · ${modelLabel(state.model)}`;
  const printHeader = () => stdout.write(header({ version: VERSION, line2: headerLine(), cwd: root }));

  /** Jarvis Code works on this folder: the first time, you say whether it may */
  const enterCode = async () => {
    if (!settings.trusted.includes(root)) {
      const home = root === homedir() ? ' This is your whole home folder; a project folder is safer.' : '';
      const choice = await ui.choose({
        title: `Jarvis Code will read the files in ${shortPath(root)} and can change them as your mode allows.${home} Work here?`,
        options: [{ label: 'Yes, work in this folder' }, { label: 'No, stay in Jarvis Chat' }],
        accent: amber,
      });
      if (choice !== 0) return false;
      settings.trusted.push(root);
      await saveSettings();
    }
    if (!code.files) await code.prepare();
    state.workspace = 'code';
    return true;
  };

  const status = () =>
    state.workspace === 'code'
      ? { left: `${amber(`▸▸ ${modeInfo(state.permission).label.toLowerCase()} mode`)} ${dim('(shift+tab to cycle)')}`, right: [`Jarvis Code in ${basename(root)}`, state.usage].filter(Boolean).join(' · ') }
      : { left: `${mint('▸▸ Jarvis Chat')} ${dim('(shift+tab: work on this folder)')}`, right: [modelLabel(state.model), state.usage].filter(Boolean).join(' · ') };

  const onModeKey = () => {
    if (state.workspace === 'chat') {
      if (!settings.trusted.includes(root)) return { switchToCode: true }; // asks first, below
      state.workspace = 'code';
      if (!code.files) void code.prepare();
      return 'code';
    }
    const index = MODES.findIndex((mode) => mode.id === state.permission);
    state.permission = MODES[(index + 1) % MODES.length].id;
    void saveSettings();
    return 'code';
  };

  const sendChat = async (text) => {
    if (text.length > MAX_MESSAGE) {
      stdout.write(red(`That message is over ${MAX_MESSAGE.toLocaleString()} characters. Make it shorter.\n\n`));
      return;
    }
    state.chat.turns.push({ role: 'user', content: text });
    const controller = new AbortController();
    ui.whileBusy(() => controller.abort());
    const thinking = spinner('chat');
    const writer = new AnswerWriter('chat');
    try {
      const answer = await ask(session, state.chat.turns, {
        mode: 'chat',
        model: state.model,
        signal: controller.signal,
        onText: (chunk) => {
          thinking.stop();
          writer.write(chunk);
        },
      });
      writer.end();
      state.chat.turns.push({ role: 'assistant', content: answer });
      void saveChat(session, state.chat).catch(() => false);
    } catch (error) {
      thinking.stop();
      writer.end();
      state.chat.turns.pop(); // your message wasn't answered; it's left out of the history
      if (controller.signal.aborted) stdout.write(dim('(stopped)\n'));
      else stdout.write(red(`${error instanceof CliError ? error.message : 'Jarvis couldn’t be reached. Check your connection and try again.'}\n`));
    }
    stdout.write('\n');
  };

  const sendCode = async (text) => {
    const { finalWords, planned } = await code.send(text);
    state.codeChat.turns.push({ role: 'user', content: text });
    if (finalWords.trim()) state.codeChat.turns.push({ role: 'assistant', content: finalWords });
    void saveChat(session, state.codeChat).catch(() => false);
    if (planned) {
      const choice = await ui.choose({
        title: 'Carry out this plan?',
        options: [
          { label: 'Yes, ask me first', detail: 'Manual mode' },
          { label: 'Yes, accept edits', detail: 'Accept edits mode' },
          { label: 'Keep planning', detail: 'tell Jarvis what to change' },
        ],
        accent: amber,
      });
      if (choice === 0 || choice === 1) {
        state.permission = choice === 0 ? 'manual' : 'acceptEdits';
        void saveSettings();
        await sendCode('Go ahead with the plan.');
      }
    }
  };

  /** Sends a message to Jarvis Chat or Jarvis Code, whichever you're in */
  const send = async (text) => {
    try {
      if (state.workspace === 'code') await sendCode(text);
      else await sendChat(text);
    } catch (error) {
      // something unexpected: say so and keep the conversation going
      stdout.write(red(`Something went wrong: ${error instanceof Error ? error.message : String(error)}\n\n`));
    }
    void refreshUsage().then(() => ui.redraw?.());
  };

  /** Runs a / command; false to quit */
  const command = async (line) => {
    const name = line.split(/\s+/)[0];
    const typed = parseCommandLine(line);
    const shared = typed ? findCommand(typed.name) : undefined;
    const args = typed?.args ?? '';
    if (shared && shared.devices.includes('terminal') && (shared.type === 'prompt' || shared.name === 'plan')) {
      // a ready-made message (/summarize, /review…) or a task to plan first: sent like one you typed
      if (shared.args && !args) {
        stdout.write(dim(`Type /${shared.name} ${shared.args}, for example /${shared.name} ${shared.name === 'plan' ? 'add a dark mode' : 'Spanish'}.\n\n`));
        return true;
      }
      // a Jarvis Code command from Jarvis Chat: switch to Jarvis Code first (it asks the first time)
      if (!shared.sides.includes(state.workspace) && shared.sides.includes('code') && !(await enterCode())) {
        stdout.write('\n');
        return true;
      }
      if (shared.name === 'plan') {
        state.permission = 'plan';
        void saveSettings();
        await send(args);
      } else await send(commandPrompt(shared, args));
      return true;
    }
    if (name === '/help') stdout.write(`${HELP_TEXT()}\n`);
    else if (name === '/model') {
      const choice = await ui.choose({
        title: `Choose the AI model for Jarvis Chat${state.workspace === 'code' ? ' (Jarvis Code always uses the Groq models, which can use its tools)' : ''}`,
        options: MODELS.map((model) => ({ label: model.name, detail: model.detail })),
        initial: Math.max(0, MODELS.findIndex((model) => model.id === state.model)),
      });
      if (choice !== null) {
        state.model = MODELS[choice].id;
        void saveSettings();
      }
      stdout.write('\n');
    } else if (name === '/mode') {
      const choice = await ui.choose({
        title: 'How much should Jarvis Code ask first?',
        options: MODES.map((mode) => ({ label: mode.label, detail: mode.detail })),
        initial: MODES.findIndex((mode) => mode.id === state.permission),
        accent: amber,
      });
      if (choice !== null) {
        state.permission = MODES[choice].id;
        void saveSettings();
        if (state.workspace === 'chat') await enterCode();
      }
      stdout.write('\n');
    } else if (name === '/code') {
      if (await enterCode()) stdout.write(dim(`Jarvis Code is working in ${shortPath(root)} · ${modeInfo(state.permission).label} mode\n\n`));
      else stdout.write('\n');
    } else if (name === '/chat') {
      state.workspace = 'chat';
      stdout.write(dim('Jarvis Chat: just chatting, no file access.\n\n'));
    } else if (name === '/new') {
      state.chat = newChat('chat');
      state.codeChat = newChat('code');
      code.reset();
      stdout.write(dim('New conversation.\n\n'));
    } else if (name === '/usage') {
      await usage().catch((error) => stdout.write(red(`${error.message}\n`)));
      stdout.write('\n');
    } else if (name === '/clear') {
      printHeader();
    } else if (name === '/logout') {
      await logout();
      return false;
    } else if (name === '/exit' || name === '/quit') return false;
    else stdout.write(dim(`No command called ${name}. Type / to see them.\n\n`));
    return true;
  };

  printHeader();
  if (start.workspace === 'code' && !(await enterCode())) state.workspace = 'chat';
  void refreshUsage().then(() => ui.redraw?.());
  let draft = '';
  try {
    for (;;) {
      const input = await ui.read({ workspace: state.workspace, status, onModeKey, draft });
      draft = '';
      if (input.exit) break;
      if (input.clear) {
        printHeader();
        continue;
      }
      if (input.switchToCode) {
        if (await enterCode()) stdout.write(dim(`Jarvis Code is working in ${shortPath(root)} · ${modeInfo(state.permission).label} mode\n\n`));
        draft = input.draft ?? '';
        continue;
      }
      if (input.text.startsWith('/')) {
        if (!(await command(input.text))) break;
        continue;
      }
      await send(input.text);
    }
  } finally {
    ui.close();
  }
  stdout.write(dim('Bye.\n'));
  exit(0);
}

// ---- the command line
const HELP = `${bold('Jarvis in your terminal')} ${dim(`(JarvisAI CLI ${VERSION})`)}

  jarvis                     chat with Jarvis (Shift+Tab or /code to work on this folder)
  jarvis --code              start in Jarvis Code, working on the files in this folder
  jarvis "question"          ask once and print the answer
  cat file | jarvis --code "review this"
                             ask about piped text (up to 20,000 characters)
  jarvis login               sign in with your JarvisAI account (in your browser)
  jarvis logout              sign out of Jarvis in this terminal
  jarvis whoami              show who's signed in
  jarvis usage               show how much of your 5-hour limit is left

Options:
  --code                     use Jarvis Code
  --model <id>               use a model from the app's model picker (default: auto)
  -h, --help                 show this help
  -v, --version              show the version

In a chat, type / for the commands. Chats are saved to your account, so they also appear in the JarvisAI app.
`;

async function main() {
  const args = argv.slice(2);
  let workspace = 'chat';
  let model;
  const words = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--code') workspace = 'code';
    else if (arg === '--model') {
      model = args[++index];
      if (!model) throw new CliError('--model needs a model id, for example: --model groq:openai/gpt-oss-120b');
    } else if (arg === '-h' || arg === '--help') {
      stdout.write(HELP);
      return;
    } else if (arg === '-v' || arg === '--version') {
      stdout.write(`${VERSION}\n`);
      return;
    } else if (arg.startsWith('-') && arg !== '-') throw new CliError(`Unknown option ${arg}. See jarvis --help.`);
    else words.push(arg);
  }

  const [first] = words;
  if (words.length === 1 && ['login', 'logout', 'whoami', 'usage', 'help'].includes(first)) {
    if (first === 'help') stdout.write(HELP);
    else await { login, logout, whoami, usage }[first]();
    return;
  }
  if (words.length || !stdin.isTTY) await once(words.join(' '), { workspace, model });
  else await interactive({ workspace, model });
}

main().catch((error) => {
  if (error instanceof CliError) fail(error.message);
  fail(error instanceof Error && /fetch failed|ENOTFOUND|ECONNREFUSED/.test(`${error.message} ${error.cause?.code ?? ''}`) ? 'Jarvis’s server couldn’t be reached. Check your connection.' : String(error?.message ?? error));
});
