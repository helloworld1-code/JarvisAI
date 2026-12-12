// Jarvis Code in the terminal: works on the folder you started Jarvis in, a step at a time. Each step goes to Jarvis's
// server, which asks a free AI model what to do next (server/src/lib/code-agent.ts); this file carries out the step
// here: reading, listing and searching straight away, and edits and commands as your mode allows. The same rules as
// the desktop Jarvis Code window (desktop/code-window/app.js): only inside this folder, never secret files.
import { spawn } from 'node:child_process';
import { lstat, mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';
import { platform } from 'node:os';
import { env, stdout } from 'node:process';

import { amber, AnswerWriter, bold, diffLines, dim, red, spinner } from './tui.js';

const STEP_BUDGET = 15_000; // characters sent with each step (the server accepts up to 18,000)
const MAX_MESSAGES = 70; // messages sent with each step (the server accepts up to 80)
const MAX_STEPS = 40;
const READ_LINES = 200;
const RESULT_CHARS = 6_000;
const COMMAND_TIMEOUT_MS = 120_000;
const SKIP_FOLDERS = new Set(['node_modules', '.git', 'dist', 'build', '.next', '.expo', '.turbo', '.cache', 'target', 'vendor', 'coverage', '__pycache__', '.venv', 'venv', 'Pods', 'DerivedData', '.gradle', '.idea']);
const SECRET_NAME = /^(\.env(\..*)?|\.npmrc|\.netrc|\.pypirc|credentials(\.json)?|secrets\.json|id_(rsa|dsa|ecdsa|ed25519).*)$|\.(pem|key|p12|pfx|keystore|jks)$/i;
const SECRET_FOLDER = /^(\.ssh|\.aws|\.gnupg|\.git)$/i;

export const MODES = [
  { id: 'manual', label: 'Manual', detail: 'asks before every edit and every command' },
  { id: 'acceptEdits', label: 'Accept edits', detail: 'changes files without asking; asks before commands' },
  { id: 'auto', label: 'Auto', detail: 'edits files and runs simple checks (tests, builds, git status) without asking; asks before new files' },
  { id: 'plan', label: 'Plan', detail: 'only looks around and shows a plan; changes nothing' },
];
export const modeInfo = (id) => MODES.find((mode) => mode.id === id) ?? MODES[0];

/** The commands Auto runs without asking: one test, build, lint or read-only git command; nothing chained */
const SIMPLE_CHECKS = [
  /^(npm|pnpm|yarn|bun) (run )?(test|lint|build|typecheck|type-check|check|format:check)( --?[\w-]+)*$/,
  /^node --test( [\w./-]+)*$/,
  /^(python3? -m )?pytest( --?[\w-]+| [\w./:-]+)*$/,
  /^go (test|build|vet)( --?[\w-]+| [\w./-]+)*$/,
  /^cargo (test|build|check|clippy)( --?[\w-]+)*$/,
  /^dotnet (build|test)( --?[\w-]+)*$/,
  /^git (status|diff|log|show)( --?[\w-]+| [\w./-]+)*$/,
];
export function isSimpleCheck(command) {
  const text = command.trim().replace(/[ \t]+/g, ' ');
  if (/[;&|<>`$(){}\\\n\r*?]/.test(text)) return false;
  if (/(^|[\s/])\.\.(?=[\s/]|$)|~|(^| )\//.test(text)) return false;
  if (/--(output|ext-diff|textconv|exec|upload-pack|config)\b| -c /.test(text)) return false;
  return SIMPLE_CHECKS.some((pattern) => pattern.test(text));
}
const PLAN_REFUSAL = 'Plan mode is on, so files are not changed and commands are not run. Finish looking around, then present your plan.';

class ToolError extends Error {}

export class CodeSession {
  /**
   * root: the folder Jarvis works in. api(path, options) talks to Jarvis's server. ui: the Terminal.
   * getMode / setMode: the permission mode, which Shift+Tab can change between steps.
   */
  constructor({ root, api, ui, getMode, setMode }) {
    this.root = root;
    this.api = api;
    this.ui = ui;
    this.getMode = getMode;
    this.setMode = setMode;
    this.messages = [];
    this.stopRequested = false;
    this.abort = null;
    this.child = null;
    this.files = '';
  }

  async prepare() {
    try {
      this.files = (await this.listFolder('.')).slice(0, 2_500);
    } catch {
      this.files = '';
    }
  }

  reset() {
    this.messages = [];
  }

  stop() {
    this.stopRequested = true;
    this.abort?.abort();
    this.killCommand();
  }

  /** Stops the running command and everything it started */
  killCommand() {
    const child = this.child;
    if (!child?.pid) return;
    try {
      if (platform() === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }).on('error', () => undefined);
      else process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill();
    }
  }

  // ---- paths: always inside the folder, never through a link that leads out, never a secret file
  parts(relativePath) {
    if (typeof relativePath !== 'string') throw new ToolError('A path is needed, like "src/app.ts".');
    const cleaned = relativePath.trim().replace(/\\/g, '/');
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

  async resolve(relativePath) {
    const parts = this.parts(relativePath);
    if (parts.some((part, index) => SECRET_FOLDER.test(part) || (index === parts.length - 1 && SECRET_NAME.test(part)))) {
      throw new ToolError('That file is off limits: Jarvis Code never opens secret files such as .env files, keys or the .git folder.');
    }
    const full = join(this.root, ...parts);
    // the nearest part that exists must really be inside the folder (a link could point anywhere)
    let existing = full;
    while (existing !== this.root) {
      try {
        await lstat(existing);
        break;
      } catch {
        existing = dirname(existing);
      }
    }
    const real = await realpath(existing).catch(() => existing);
    if (real !== this.root && !real.startsWith(this.root + sep)) {
      throw new ToolError('That path goes through a link that leads outside the project folder, so Jarvis Code won’t use it.');
    }
    return { full, display: parts.join('/') || '.' };
  }

  // ---- the tools
  async listFolder(relativePath) {
    const { full, display } = await this.resolve(relativePath || '.');
    const entries = await readdir(full, { withFileTypes: true });
    const names = entries
      .filter((entry) => !(entry.isDirectory() && SECRET_FOLDER.test(entry.name)))
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.isSymbolicLink() ? `${entry.name} (link)` : entry.name));
    const shown = names.slice(0, 200);
    let text = `${display}:\n${shown.join('\n') || '(empty folder)'}`;
    if (names.length > shown.length) text += `\n…and ${names.length - shown.length} more`;
    return text;
  }

  async readFile(relativePath, startLine, endLine) {
    const { full, display } = await this.resolve(relativePath);
    const info = await stat(full).catch(() => null);
    if (!info) throw new ToolError(`There is no file at ${display}.`);
    if (info.isDirectory()) throw new ToolError(`${display} is a folder; use list_files.`);
    if (info.size > 2_000_000) throw new ToolError(`${display} is too big to read (over 2 MB).`);
    const text = await readFile(full, 'utf8');
    if (text.includes('\u0000')) throw new ToolError(`${display} isn’t a text file.`);
    const lines = text.split(/\r?\n/);
    if (lines.length > 1 && lines.at(-1) === '') lines.pop();
    const start = Math.max(1, Number.isInteger(startLine) ? startLine : 1);
    if (start > lines.length) throw new ToolError(`${display} has only ${lines.length} line${lines.length === 1 ? '' : 's'}.`);
    const end = Math.min(lines.length, Number.isInteger(endLine) ? endLine : start + READ_LINES - 1, start + READ_LINES - 1);
    const width = String(end).length;
    let body = '';
    for (let number = start; number <= end; number++) {
      const line = `${String(number).padStart(width)}| ${lines[number - 1]}\n`;
      if (body.length + line.length > RESULT_CHARS - 200) {
        return `${display} (lines ${start}–${number - 1} of ${lines.length}):\n${body}(stopped at line ${number - 1} to keep this short; read on with start_line=${number})\n`;
      }
      body += line;
    }
    const more = end < lines.length ? `(${lines.length - end} more lines; read on with start_line=${end + 1})\n` : '';
    return `${display} (lines ${start}–${end} of ${lines.length}):\n${body}${more}`;
  }

  async search(query, relativePath) {
    if (typeof query !== 'string' || !query.trim()) throw new ToolError('Say what text to search for.');
    const needle = query.toLowerCase();
    const start = await this.resolve(relativePath || '.');
    const matches = [];
    let filesSeen = 0;
    const walk = async (folder) => {
      if (matches.length >= 40 || filesSeen >= 1_500) return;
      let entries;
      try {
        entries = await readdir(folder, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (matches.length >= 40 || filesSeen >= 1_500) return;
        if (entry.isSymbolicLink()) continue;
        const full = join(folder, entry.name);
        if (entry.isDirectory()) {
          if (!SKIP_FOLDERS.has(entry.name) && !SECRET_FOLDER.test(entry.name)) await walk(full);
          continue;
        }
        if (SECRET_NAME.test(entry.name)) continue;
        const info = await stat(full).catch(() => null);
        if (!info || info.size > 300_000) continue;
        filesSeen++;
        const text = await readFile(full, 'utf8').catch(() => null);
        if (text === null || text.includes('\u0000')) continue;
        const lines = text.split(/\r?\n/);
        const shown = relative(this.root, full).split(sep).join('/');
        for (let index = 0; index < lines.length && matches.length < 40; index++) {
          if (lines[index].toLowerCase().includes(needle)) matches.push(`${shown}:${index + 1}: ${lines[index].trim().slice(0, 160)}`);
        }
      }
    };
    await walk(start.full);
    if (!matches.length) return `No matches for "${query}" in ${start.display}.`;
    const count = `${matches.length}${matches.length === 40 ? '+' : ''} match${matches.length === 1 ? '' : 'es'}`;
    return `${count} for "${query}":\n${matches.join('\n')}`.slice(0, RESULT_CHARS);
  }

  /** What the mode says about an edit or a command: 'ask', 'go' (without asking) or 'refuse' (Plan) */
  gate(kind, command) {
    const mode = this.getMode();
    if (mode === 'plan') return 'refuse';
    if (kind === 'create') return mode === 'manual' || mode === 'auto' ? 'ask' : 'go';
    if (kind === 'edit') return mode === 'manual' ? 'ask' : 'go';
    return mode === 'auto' && isSimpleCheck(command) ? 'go' : 'ask';
  }

  /** Shows the change or command, then asks or goes ahead as the mode says. True to go ahead. */
  async allowed(kind, title, body, command) {
    stdout.write(`${amber('●')} ${bold(title)}\n${body}\n`);
    if (this.gate(kind, command) === 'go') {
      stdout.write(dim(`  ↳ done without asking (${modeLabelFor(this.getMode())} mode)\n`));
      return true;
    }
    const options =
      kind === 'edit' || kind === 'create'
        ? [{ label: 'Yes' }, { label: 'Yes, and don’t ask again for edits', detail: 'switches to Accept edits' }, { label: 'No' }]
        : [{ label: 'Yes' }, { label: 'No' }];
    const choice = await this.ui.choose({ title: kind === 'edit' || kind === 'create' ? 'Make this change?' : 'Run this command?', options, accent: amber });
    this.ui.whileBusy(() => this.stop());
    if (choice === null) {
      this.stop();
      return false;
    }
    if ((kind === 'edit' || kind === 'create') && choice === 1) this.setMode('acceptEdits');
    return options[choice].label !== 'No';
  }

  async editFile(relativePath, oldText, newText) {
    if (this.gate('edit') === 'refuse') return PLAN_REFUSAL;
    if (typeof oldText !== 'string' || !oldText) throw new ToolError('old_text is needed: copy the exact text to replace from the file.');
    if (typeof newText !== 'string') throw new ToolError('new_text is needed.');
    const { full, display } = await this.resolve(relativePath);
    const before = await readFile(full, 'utf8').catch(() => null);
    if (before === null) throw new ToolError(`There is no file at ${display}. Use write_file to create one.`);
    const crlf = before.includes('\r\n');
    const find = crlf ? oldText.replace(/\r?\n/g, '\r\n') : oldText;
    const replacement = crlf ? newText.replace(/\r?\n/g, '\r\n') : newText;
    const count = before.split(find).length - 1;
    if (count === 0) throw new ToolError(`old_text wasn’t found in ${display}. Read the file again and copy the text exactly.`);
    if (count > 1) throw new ToolError(`old_text appears ${count} times in ${display}. Include more surrounding lines so it appears once.`);
    const after = before.replace(find, () => replacement);
    if (!(await this.allowed('edit', `Change ${display}`, diffLines(before.replace(/\r\n/g, '\n'), after.replace(/\r\n/g, '\n'))))) {
      return `The user did not allow this change to ${display}.`;
    }
    if ((await readFile(full, 'utf8')) !== before) return `${display} changed while waiting, so the edit was not made. Read it again first.`;
    await writeFile(full, after);
    return `Changed ${display}.`;
  }

  async writeFile(relativePath, content) {
    if (this.gate('edit') === 'refuse') return PLAN_REFUSAL;
    if (typeof content !== 'string') throw new ToolError('content is needed.');
    if (content.length > 200_000) throw new ToolError('That file is too big to write in one go.');
    const { full, display } = await this.resolve(relativePath);
    const info = await stat(full).catch(() => null);
    if (info?.isDirectory()) throw new ToolError(`${display} is a folder.`);
    const before = info ? await readFile(full, 'utf8') : '';
    if (!(await this.allowed(info ? 'edit' : 'create', `${info ? 'Replace all of' : 'Create'} ${display}`, diffLines(before.replace(/\r\n/g, '\n'), content)))) {
      return `The user did not allow writing ${display}.`;
    }
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, content);
    return info ? `Replaced ${display}.` : `Created ${display}.`;
  }

  async runCommand(command) {
    if (typeof command !== 'string' || !command.trim()) throw new ToolError('Say which command to run.');
    if (this.gate('command', command) === 'refuse') return PLAN_REFUSAL;
    if (command.length > 2_000) throw new ToolError('That command is too long.');
    if (!(await this.allowed('command', 'Run a command', dim(`  $ ${command}`), command))) return `The user did not allow running: ${command}`;
    const windows = platform() === 'win32';
    const shell = windows ? 'cmd.exe' : env.SHELL || '/bin/sh';
    let output = '';
    let timedOut = false;
    let lineStart = true;
    const code = await new Promise((resolve) => {
      this.child = spawn(shell, windows ? ['/d', '/s', '/c', command] : ['-c', command], {
        cwd: this.root,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: !windows, // its own process group, so stopping it stops what it started too
        windowsHide: true,
      });
      const show = (data) => {
        const text = data.toString();
        output += text;
        if (output.length > 200_000) output = output.slice(-100_000);
        // indented under the command, so it's clear what printed it
        let shown = '';
        for (const char of text) {
          if (lineStart && char !== '\n') shown += '    ';
          shown += char;
          lineStart = char === '\n';
        }
        stdout.write(dim(shown));
      };
      this.child.stdout.setEncoding('utf8'); // a character split between two pieces of output stays whole
      this.child.stderr.setEncoding('utf8');
      this.child.stdout.on('data', show);
      this.child.stderr.on('data', show);
      const timer = setTimeout(() => {
        timedOut = true;
        this.killCommand();
      }, COMMAND_TIMEOUT_MS);
      this.child.on('error', (error) => {
        output += `\n${error.message}\n`;
        clearTimeout(timer);
        resolve(null); // it couldn't start
      });
      this.child.on('close', (exitCode) => {
        clearTimeout(timer);
        resolve(exitCode);
      });
    });
    this.child = null;
    if (!lineStart) stdout.write('\n');
    const ending = timedOut
      ? 'It was stopped after 2 minutes.'
      : this.stopRequested
        ? 'You stopped it.'
        : code === null
          ? 'It didn’t finish (it couldn’t start, or something stopped it).'
          : `It finished with exit code ${code}.`;
    stdout.write(dim(`  ↳ ${ending}\n`));
    const tail = output.length > RESULT_CHARS - 300 ? `…${output.slice(-(RESULT_CHARS - 300))}` : output;
    return `Ran: ${command}\n${ending}\nOutput:\n${tail || '(no output)'}`;
  }

  async runTool(call) {
    let args;
    try {
      args = JSON.parse(call.arguments || '{}');
    } catch {
      return 'Those tool arguments weren’t valid JSON. Try again.';
    }
    if (!args || typeof args !== 'object' || Array.isArray(args)) return 'Tool arguments must be a JSON object. Try again.';
    const activity = (verb, what) => stdout.write(`${amber('●')} ${bold(verb)} ${dim(what)}\n`);
    const found = (text) => {
      stdout.write(dim(`  ↳ ${text}\n`));
    };
    try {
      switch (call.name) {
        case 'list_files': {
          activity('List', args.path || '.');
          const result = await this.listFolder(args.path);
          const more = /…and (\d+) more$/.exec(result);
          const count = result.split('\n').length - 1 + (more ? Number(more[1]) - 1 : 0);
          found(result.endsWith('(empty folder)') ? 'empty folder' : `${count} item${count === 1 ? '' : 's'}`);
          return result;
        }
        case 'read_file': {
          activity('Read', args.path);
          const result = await this.readFile(args.path, args.start_line, args.end_line);
          const [, first, last, total] = /\(lines (\d+)–(\d+) of (\d+)\)/.exec(result) ?? [];
          found(!total ? 'read' : first === '1' && last === total ? `${total} line${total === '1' ? '' : 's'}` : `lines ${first}–${last} of ${total}`);
          return result;
        }
        case 'search': {
          activity('Search', `“${args.query}”`);
          const result = await this.search(args.query, args.path);
          found(result.startsWith('No matches') ? 'no matches' : result.slice(0, result.indexOf(' for ')));
          return result;
        }
        case 'edit_file':
        case 'write_file':
        case 'run_command': {
          const result =
            call.name === 'edit_file'
              ? await this.editFile(args.path, args.old_text, args.new_text)
              : call.name === 'write_file'
                ? await this.writeFile(args.path, args.content)
                : await this.runCommand(args.command);
          if (result === PLAN_REFUSAL) stdout.write(dim(`  ↳ plan mode: ${call.name === 'run_command' ? 'no commands yet' : `${args.path} left as it is`}\n`));
          return result;
        }
        default:
          return `There is no tool called ${call.name}.`;
      }
    } catch (error) {
      const message = error instanceof ToolError ? error.message : `That didn’t work: ${error instanceof Error ? error.message : String(error)}`;
      stdout.write(dim(`  ↳ ${message}\n`));
      return message;
    }
  }

  // ---- fitting a step into the free plan's allowance
  stepSize(messages) {
    return (
      messages.reduce((sum, turn) => sum + (turn.content?.length ?? 0) + (turn.tool_calls ?? []).reduce((total, call) => total + call.arguments.length, 0), 0) +
      this.files.length +
      basename(this.root).length
    );
  }

  fit(messages) {
    let kept = messages;
    if (kept.length > MAX_MESSAGES) {
      let start = kept.length - (MAX_MESSAGES - 1);
      while (start < kept.length && kept[start].role === 'tool') start++;
      kept = [kept[0], ...kept.slice(start)];
    }
    const fitted = kept.map((turn) => ({ ...turn }));
    const removed = '[Removed to save space. Use the tool again if you need this.]';
    const toolIndexes = fitted.map((turn, index) => (turn.role === 'tool' ? index : -1)).filter((index) => index >= 0);
    for (const index of toolIndexes.slice(0, -2)) {
      if (this.stepSize(fitted) <= STEP_BUDGET) return fitted;
      if (fitted[index].content.length > removed.length) fitted[index].content = removed;
    }
    for (const turn of fitted.slice(0, -2)) {
      if (this.stepSize(fitted) <= STEP_BUDGET) return fitted;
      if (turn.role === 'assistant') {
        if (turn.content.length > 300) turn.content = `${turn.content.slice(0, 300)}…`;
        turn.tool_calls = turn.tool_calls?.map((call) => (call.arguments.length > 400 ? { ...call, arguments: JSON.stringify({ note: 'shortened to save space' }) } : call));
      }
    }
    for (const index of toolIndexes.slice(-2)) {
      const over = this.stepSize(fitted) - STEP_BUDGET;
      if (over <= 0) return fitted;
      fitted[index].content = `${fitted[index].content.slice(0, Math.max(500, fitted[index].content.length - over - 100))}\n[Cut short to save space.]`;
    }
    return this.stepSize(fitted) <= STEP_BUDGET ? fitted : null;
  }

  /**
   * Works on your message until Jarvis is done or needs you. Returns Jarvis's final words (for saving the chat), and
   * whether the task ended with a plan (Plan mode).
   */
  async send(text) {
    this.messages.push({ role: 'user', content: text });
    this.stopRequested = false;
    this.ui.whileBusy(() => this.stop());
    const project = { name: basename(this.root), ...(this.files ? { files: this.files } : {}) };
    let finalWords = '';
    let planned = false;
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        if (this.stopRequested) break;
        const messages = this.fit(this.messages);
        if (!messages) {
          stdout.write(red('This conversation is too long for the free AI plan. Type /new and ask about a smaller part.\n'));
          break;
        }
        const thinking = spinner('code');
        this.abort = new AbortController();
        let answer;
        try {
          answer = await this.api('/api/code/step', { method: 'POST', body: { messages, project, mode: this.getMode() }, signal: this.abort.signal });
        } catch {
          thinking.stop();
          if (!this.stopRequested) stdout.write(red('Jarvis’s server didn’t answer. Check your connection, then try again.\n'));
          break;
        } finally {
          this.abort = null;
        }
        thinking.stop();
        if (answer.status === 401) {
          stdout.write(red('You’re signed out. Run: jarvis login\n'));
          break;
        }
        if (answer.status === 429 && typeof answer.data?.retryAfter === 'number') {
          // the free plan's per-minute allowance: wait, then try the same step again
          const waiting = spinner('code', 'The free AI plan’s limit for this minute is used up. Waiting');
          for (let left = answer.data.retryAfter; left > 0 && !this.stopRequested; left--) {
            waiting.update(`The free AI plan’s limit for this minute is used up. Continuing in ${left}s`);
            await new Promise((resolve) => setTimeout(resolve, 1_000));
          }
          waiting.stop();
          step--;
          continue;
        }
        if (answer.status !== 200 || !answer.data?.message) {
          stdout.write(red(`${answer.data?.error ?? 'Something went wrong. Try again.'}\n`));
          break;
        }
        const reply = { ...answer.data.message, tool_calls: (answer.data.message.tool_calls ?? []).slice(0, 8) }; // the server takes up to 8 a step
        this.messages.push({ role: 'assistant', content: reply.content ?? '', tool_calls: reply.tool_calls.length ? reply.tool_calls : undefined });
        if (reply.content?.trim()) {
          const writer = new AnswerWriter('code');
          writer.write(reply.content);
          writer.end();
          finalWords = reply.content;
        }
        if (!reply.tool_calls?.length) {
          planned = this.getMode() === 'plan' && Boolean(reply.content?.trim());
          break;
        }
        for (const call of reply.tool_calls) {
          if (this.stopRequested) {
            this.messages.push({ role: 'tool', tool_call_id: call.id, content: 'The user stopped the task.' });
            continue;
          }
          const result = await this.runTool(call);
          this.messages.push({ role: 'tool', tool_call_id: call.id, content: result });
        }
        if (step === MAX_STEPS - 1) stdout.write(dim(`Jarvis stopped after ${MAX_STEPS} steps. Send a message to keep going.\n`));
      }
    } finally {
      // a task stopped in the middle leaves tool calls without results: close them so the next message works
      const last = this.messages.at(-1);
      if (last?.role === 'assistant' && last.tool_calls?.length) {
        for (const call of last.tool_calls) this.messages.push({ role: 'tool', tool_call_id: call.id, content: 'The user stopped the task.' });
      }
      if (this.stopRequested) stdout.write(dim('(stopped)\n'));
      stdout.write('\n');
    }
    return { finalWords, planned };
  }
}

const modeLabelFor = (id) => modeInfo(id).label;
