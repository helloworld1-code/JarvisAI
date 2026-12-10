#!/usr/bin/env node
// Jarvis in your terminal: chat with Jarvis or Jarvis Code from the command line, with your JarvisAI account.
// Signing in works like the desktop app: you press Connect in your browser, and this program gets its own session.
// No dependencies: only Node.js 18.17 or newer.
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { argv, env, exit, stderr, stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline';

const VERSION = '10.1.0';
// where the sign-in page and the API live (JARVIS_SITE and JARVIS_API point a test copy elsewhere)
const SITE = (env.JARVIS_SITE || 'https://jarvisai.expo.app').replace(/\/+$/, '');
const API = (env.JARVIS_API || SITE).replace(/\/+$/, '');
const CONFIG_DIR =
  platform() === 'win32'
    ? join(env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'jarvisai')
    : join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'jarvisai');
const SESSION_FILE = join(CONFIG_DIR, 'session.json');

// the server's limits for one chat request (server/src/lib/ai.ts)
const MAX_TURNS = 14;
const MAX_MESSAGE = 4_000;
const MAX_TOTAL = 34_000;
const MAX_PIPED = 20_000;

// ---- output
const useColor = stdout.isTTY && !env.NO_COLOR;
const paint = (code) => (text) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : String(text));
const dim = paint('2');
const bold = paint('1');
const red = paint('31');
const cyan = paint('36');

class CliError extends Error {}

function fail(message) {
  stderr.write(`${red('Error:')} ${message}\n`);
  exit(1);
}

// ---- the saved session (a file only you can read)
async function loadSession() {
  try {
    const saved = JSON.parse(await readFile(SESSION_FILE, 'utf8'));
    return typeof saved.token === 'string' ? saved : null;
  } catch {
    return null;
  }
}

async function saveSession(session) {
  await mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  await writeFile(SESSION_FILE, JSON.stringify(session, null, 2), { mode: 0o600 });
  await chmod(SESSION_FILE, 0o600).catch(() => undefined);
}

// ---- talking to Jarvis's server
function api(path, { method = 'GET', body, token, signal } = {}) {
  const headers = { Accept: 'application/json', 'User-Agent': `jarvisai-cli/${VERSION}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
}

async function readError(response) {
  const data = await response.json().catch(() => null);
  if (response.status === 401) return 'You’re not signed in. Run: jarvisai login';
  if (typeof data?.error === 'string') return data.error;
  return `Jarvis’s server answered ${response.status}. Try again in a moment.`;
}

async function requireSession() {
  const session = await loadSession();
  if (!session) throw new CliError('You’re not signed in. Run: jarvisai login');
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
      await saveSession({ token: data.token, email: user.email ?? '' });
      stdout.write(`Signed in as ${bold(user.email ?? 'your account')}. Run ${cyan('jarvisai')} to start chatting.\n`);
      return;
    }
  }
  throw new CliError('That took too long, so it was stopped. Run jarvisai login to try again.');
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

async function usage() {
  const session = await requireSession();
  const response = await api('/api/usage', { token: session.token });
  if (!response.ok) throw new CliError(await readError(response));
  const { used, cap, resetsAt } = await response.json();
  const percent = cap ? Math.min(100, Math.round((used / cap) * 100)) : 0;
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

/** Sends the chat and writes Jarvis's answer as it arrives; returns the whole answer */
async function ask(session, turns, { mode, model, signal, onFirstText }) {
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
        if (!answer) onFirstText?.();
        answer += event.v;
        stdout.write(event.v);
      } else if (event.t === 'error') failure = typeof event.message === 'string' ? event.message : 'Jarvis couldn’t finish this reply.';
      else if (event.t === 'done') finished = true;
    }
  }
  if (failure) throw new CliError(failure);
  if (!finished || !answer.trim()) throw new CliError('Jarvis didn’t send an answer. Try again.');
  if (!answer.endsWith('\n')) stdout.write('\n');
  return answer;
}

/** Saves the chat to your account, so it's also in the app's chat list (Chat or Code) */
async function saveChat(session, chat) {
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

/** A small "thinking" line while waiting for the first words (only in a real terminal) */
function thinking() {
  if (!stderr.isTTY) return () => undefined;
  const frames = ['·  ', '·· ', '···', ' ··', '  ·', '   '];
  let index = 0;
  const timer = setInterval(() => stderr.write(`\r${dim(`Jarvis is thinking ${frames[index++ % frames.length]}`)}`), 150);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    stderr.write('\r\u001b[2K');
  };
}

async function readPiped() {
  if (stdin.isTTY) return '';
  let text = '';
  for await (const chunk of stdin) text += chunk;
  return text;
}

/** One question, one answer, then exit (for scripts and pipes) */
async function once(question, { mode, model }) {
  const session = await requireSession();
  const piped = await readPiped();
  if (!question.trim() && !piped.trim()) throw new CliError('Nothing to ask. Type a question, or run jarvisai on its own to chat.');
  if (question.length > MAX_MESSAGE) throw new CliError(`Your question is over ${MAX_MESSAGE.toLocaleString()} characters.`);
  if (piped.length > MAX_PIPED) throw new CliError(`The piped text is over ${MAX_PIPED.toLocaleString()} characters. Send a smaller part.`);
  const turn = {
    role: 'user',
    content: question.trim() || 'Here is some text.',
    ...(piped.trim() ? { attachments: [{ kind: 'text', name: 'piped input', mimeType: 'text/plain', text: piped }] } : {}),
  };
  const chat = newChat(mode);
  chat.turns.push(turn);
  const controller = new AbortController();
  process.once('SIGINT', () => {
    controller.abort();
    stderr.write('\nStopped.\n');
    exit(130);
  });
  const stop = thinking();
  try {
    const answer = await ask(session, chat.turns, { mode, model, signal: controller.signal, onFirstText: stop });
    chat.turns.push({ role: 'assistant', content: answer });
    await saveChat(session, chat).catch(() => false);
  } finally {
    stop();
  }
}

const HELP_IN_CHAT = `
  /code        switch to Jarvis Code (coding help; a new chat)
  /chat        switch to Jarvis Chat (a new chat)
  /new         start a new chat
  /model <id>  use a model from the app's model picker, or /model auto
  /usage       how much of your 5-hour limit is left
  /exit        quit (or press Ctrl+D)
  """          start or end a message of several lines (for pasting code)
  Ctrl+C stops a reply.
`;

/** The chat in your terminal */
async function interactive({ mode: startMode, model: startModel }) {
  let session = await requireSession();
  let model = startModel;
  let chat = newChat(startMode);
  let busy = null; // the AbortController of the reply being written
  let multiline = null;
  let saveWarned = false;

  const rl = createInterface({ input: stdin, output: stdout, terminal: true, historySize: 200 });
  let closed = false;
  rl.on('close', () => {
    closed = true;
  });
  const label = () => (chat.mode === 'code' ? 'Jarvis Code' : 'Jarvis');
  const setPrompt = () => rl.setPrompt(multiline ? dim('… ') : `${cyan(chat.mode === 'code' ? 'code' : 'you')} ${dim('›')} `);

  stdout.write(`\n${bold(label())} ${dim(`· signed in as ${session.email || 'your account'} · /help for commands`)}\n\n`);
  setPrompt();
  rl.prompt();

  rl.on('SIGINT', () => {
    if (busy) {
      busy.abort();
      return;
    }
    if (rl.line) {
      // clear what you were typing
      rl.write(null, { ctrl: true, name: 'u' });
      stdout.write('\n');
      rl.prompt();
      return;
    }
    rl.close();
  });

  const send = async (text) => {
    if (text.length > MAX_MESSAGE) {
      stdout.write(red(`That message is over ${MAX_MESSAGE.toLocaleString()} characters. Make it shorter.\n`));
      return;
    }
    chat.turns.push({ role: 'user', content: text });
    busy = new AbortController();
    rl.pause();
    stdout.write(`\n${bold(label())}\n`);
    const stop = thinking();
    try {
      const answer = await ask(session, chat.turns, { mode: chat.mode, model, signal: busy.signal, onFirstText: stop });
      chat.turns.push({ role: 'assistant', content: answer });
      const saved = await saveChat(session, chat).catch(() => false);
      if (!saved && !saveWarned) {
        saveWarned = true;
        stdout.write(dim('(This chat couldn’t be saved to your account; it continues here.)\n'));
      }
    } catch (error) {
      stop();
      chat.turns.pop(); // your message wasn't answered; it's left out of the history
      if (busy.signal.aborted) stdout.write(dim('\n(stopped)\n'));
      else stdout.write(red(`${error instanceof CliError ? error.message : 'Jarvis couldn’t be reached. Check your connection and try again.'}\n`));
    } finally {
      stop();
      busy = null;
      stdout.write('\n');
      rl.resume();
    }
  };

  const command = async (line) => {
    const [name, ...rest] = line.slice(1).split(/\s+/);
    switch (name) {
      case 'help':
        stdout.write(HELP_IN_CHAT);
        break;
      case 'code':
      case 'chat':
        chat = newChat(name);
        stdout.write(dim(`Switched to ${label()}. New chat.\n`));
        break;
      case 'new':
        chat = newChat(chat.mode);
        stdout.write(dim('New chat.\n'));
        break;
      case 'model':
        if (!rest[0]) stdout.write(dim(`Model: ${model ?? 'auto (any free model)'}\n`));
        else {
          model = rest[0] === 'auto' ? undefined : rest[0];
          stdout.write(dim(`Model: ${model ?? 'auto (any free model)'}\n`));
        }
        break;
      case 'usage':
        await usage().catch((error) => stdout.write(red(`${error.message}\n`)));
        break;
      case 'exit':
      case 'quit':
        rl.close();
        return;
      default:
        stdout.write(dim(`No command called /${name}. Type /help.\n`));
    }
  };

  rl.on('line', async (raw) => {
    if (busy) return;
    const line = raw.replace(/\s+$/, '');
    if (multiline) {
      if (line.trim() === '"""') {
        const text = multiline.join('\n').trim();
        multiline = null;
        setPrompt();
        if (text) await send(text);
      } else multiline.push(raw);
      setPrompt();
      rl.prompt();
      return;
    }
    if (line.trim() === '"""') {
      multiline = [];
      setPrompt();
      rl.prompt();
      return;
    }
    if (!line.trim()) {
      rl.prompt();
      return;
    }
    if (line.startsWith('/')) await command(line.trim());
    else await send(line.trim());
    session = (await loadSession()) ?? session;
    setPrompt();
    if (!closed) rl.prompt();
  });

  await new Promise((resolve) => (closed ? resolve() : rl.on('close', resolve)));
  stdout.write(dim('\nBye.\n'));
}

// ---- the command line
const HELP = `${bold('Jarvis in your terminal')} ${dim(`(JarvisAI CLI ${VERSION})`)}

  jarvisai                      chat with Jarvis
  jarvisai --code               chat with Jarvis Code (coding help)
  jarvisai "question"           ask once and print the answer
  cat file | jarvisai --code "review this"
                                ask about piped text (up to 20,000 characters)
  jarvisai login                sign in with your JarvisAI account (in your browser)
  jarvisai logout               sign out of Jarvis in this terminal
  jarvisai whoami               show who's signed in
  jarvisai usage                show how much of your 5-hour limit is left

Options:
  --code                        use Jarvis Code
  --model <id>                  use a model from the app's model picker (default: auto)
  -h, --help                    show this help
  -v, --version                 show the version

Chats are saved to your account, so they also appear in the JarvisAI app.
`;

async function main() {
  const args = argv.slice(2);
  let mode = 'chat';
  let model;
  const words = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--code') mode = 'code';
    else if (arg === '--model') {
      model = args[++index];
      if (!model) throw new CliError('--model needs a model id, for example: --model groq:openai/gpt-oss-120b');
    } else if (arg === '-h' || arg === '--help') {
      stdout.write(HELP);
      return;
    } else if (arg === '-v' || arg === '--version') {
      stdout.write(`${VERSION}\n`);
      return;
    } else if (arg.startsWith('-') && arg !== '-') throw new CliError(`Unknown option ${arg}. See jarvisai --help.`);
    else words.push(arg);
  }

  const [first] = words;
  if (words.length === 1 && ['login', 'logout', 'whoami', 'usage', 'help'].includes(first)) {
    if (first === 'help') stdout.write(HELP);
    else await { login, logout, whoami, usage }[first]();
    return;
  }
  if (words.length || !stdin.isTTY) await once(words.join(' '), { mode, model });
  else await interactive({ mode, model });
}

main().catch((error) => {
  if (error instanceof CliError) fail(error.message);
  fail(error instanceof Error && /fetch failed|ENOTFOUND|ECONNREFUSED/.test(`${error.message} ${error.cause?.code ?? ''}`) ? 'Jarvis’s server couldn’t be reached. Check your connection.' : String(error?.message ?? error));
});
