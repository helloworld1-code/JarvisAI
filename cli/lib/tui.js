// The look of Jarvis in your terminal: the header with Jarvis, the message box with its status line and command
// menu, pickers, the thinking spinner and replies with simple formatting. Plain Node.js (ANSI escape codes and raw
// keyboard input), no packages.
import { homedir } from 'node:os';
import { env, stdin, stdout } from 'node:process';

import { commandsFor, describeCommand, filterCommands } from './commands.js';

export const COLOR = Boolean(stdout.isTTY) && !env.NO_COLOR && env.TERM !== 'dumb';
const sgr = (open, close) => (text) => (COLOR ? `\x1b[${open}m${text}\x1b[${close}m` : String(text));
export const dim = sgr('2', '22');
export const bold = sgr('1', '22');
export const red = sgr('31', '39');
export const green = sgr('32', '39');
export const mint = sgr('38;5;79', '39'); // Jarvis Chat, and Jarvis's antenna
export const amber = sgr('38;5;215', '39'); // Jarvis Code
const codeText = sgr('38;5;223', '39');
export const accentFor = (workspace) => (workspace === 'code' ? amber : mint);

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
export const withoutStyles = (text) => text.replace(ANSI, '');
export const visibleLength = (text) => withoutStyles(text).length;
/**
 * Text from Jarvis, a file or a command, made safe to print. A terminal obeys some characters instead of printing them:
 * they move the cursor, hide or write over what you see, or turn the order of the letters round. Here they're shown,
 * as \x1b or \u202e, and do nothing. New lines and tabs stay.
 */
export const plain = (text) =>
  String(text).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, (char) => {
    const code = char.charCodeAt(0);
    return code < 256 ? `\\x${code.toString(16).padStart(2, '0')}` : `\\u${code.toString(16)}`;
  });
/** The same for what is on one line, such as a file's name */
export const plainLine = (text) => plain(text).replaceAll('\n', '\\x0a');
export const columns = () => Math.max(30, stdout.columns || 80);
const fit = (text, width) => (visibleLength(text) <= width ? text : `${withoutStyles(text).slice(0, width - 1)}…`);

// ---- Jarvis: a little robot with an antenna and a </> code sign for a face, in line-drawing characters (they join
// cleanly in every terminal). Every row is 7 columns wide, so the text beside it lines up.
const robotRows = () => [
  `   ${amber('●')}   `,
  mint('╭──┴──╮'),
  `${mint('│')} ${bold(mint('</>'))} ${mint('│')}`,
  mint('╰─────╯'),
];

export const shortPath = (path) => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);

/**
 * The start screen: a clear screen with Jarvis, the version, the mode and the folder at the top, and room below so the
 * message box starts at the bottom of the window.
 */
export function header({ version, line2, cwd }) {
  const text = [`${bold('JarvisAI')} ${dim(`v${version}`)}`, dim(line2), dim(shortPath(cwd))];
  // the text sits beside the robot's head, one row below the antenna
  const art = COLOR ? robotRows() : [];
  const rows = art.length ? art.map((row, index) => (text[index - 1] ? `${row}  ${text[index - 1]}` : row)) : text;
  const lines = rows.join('\n');
  if (!stdout.isTTY) return `\n${lines}\n\n`;
  const room = Math.max(1, (stdout.rows || 24) - rows.length - 5); // 5: the box and its status line, and a spare row
  return `\x1b[2J\x1b[H${lines}\n${'\n'.repeat(room)}`;
}

// ---- commands you can type after /: the terminal's share of the list the app uses too (commands.js)
/** [name, description, command] for each command the terminal has, in the shared list's order */
export const COMMANDS = commandsFor('terminal').map((command) => [`/${command.name}`, describeCommand(command, 'terminal'), command]);
const HINTS = ['Try “explain this error”', 'Try “write a function that…”', 'Ask Jarvis anything', 'Try “review this code”'];

/**
 * The keyboard and the message box. One handler at a time receives keys: the message box while you type, a picker
 * while it's open, and the stop keys while Jarvis is working.
 */
export class Terminal {
  constructor() {
    this.history = [];
    this.handler = null;
    this.queue = []; // keys typed between one handler and the next, kept for the message box
    this.pasteBuffer = null;
    this.drawn = null; // what's on screen below the cursor's line: { up: rows above the cursor in the drawing }
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    stdin.on('data', (data) => this.receive(data));
    stdout.on('resize', () => this.redraw?.());
    // pasted text arrives marked, so several pasted lines become one message instead of one message per line
    stdout.write('\x1b[?2004h');
    this.open = true;
    process.once('exit', () => this.open && stdout.write('\x1b[?2004l'));
  }

  close() {
    this.open = false;
    stdout.write('\x1b[?2004l');
    stdin.setRawMode(false);
    stdin.pause();
  }

  /** Splits what the keyboard sent into keys, escape sequences and pasted text */
  receive(data) {
    let rest = data;
    while (rest.length) {
      if (this.pasteBuffer !== null) {
        const end = rest.indexOf('\x1b[201~');
        if (end < 0) {
          this.pasteBuffer += rest;
          return;
        }
        const text = this.pasteBuffer + rest.slice(0, end);
        this.pasteBuffer = null;
        this.dispatch({ paste: text });
        rest = rest.slice(end + 6);
        continue;
      }
      if (rest.startsWith('\x1b[200~')) {
        this.pasteBuffer = '';
        rest = rest.slice(6);
        continue;
      }
      if (rest[0] === '\x1b') {
        const sequence = /^\x1b(\[[0-9;]*[A-Za-z~]|O[A-Za-z]|[^\x1b])?/.exec(rest)[0];
        this.dispatch({ key: sequence });
        rest = rest.slice(sequence.length);
        continue;
      }
      const char = String.fromCodePoint(rest.codePointAt(0));
      this.dispatch({ key: char });
      rest = rest.slice(char.length);
    }
  }

  /** Gives a key to whoever is listening, or keeps it for the message box (typing ahead) */
  dispatch(event) {
    if (this.handler) this.handler(event);
    else if (this.queue.length < 10_000) this.queue.push(event);
  }

  /** Hands the keys typed ahead to the message box's handler, until it finishes */
  flush(handler) {
    while (this.queue.length && this.handler === handler) handler(this.queue.shift());
  }

  /** While Jarvis works: Ctrl+C or Esc calls onStop */
  whileBusy(onStop) {
    this.redraw = null;
    let stopping = false;
    this.handler = (event) => {
      if (event.key === '\x03' || event.key === '\x1b') {
        this.queue = [];
        // Ctrl+C again while Jarvis is still stopping quits, as it does on an empty box
        if (stopping && event.key === '\x03') this.queue.push(event);
        stopping = true;
        onStop();
      } else if (this.queue.length < 10_000) this.queue.push(event); // you can type your next message meanwhile
    };
  }

  // ---- drawing a block of rows that can be redrawn in place (the box, a picker)
  /** Draws rows, then puts the cursor on row `cursorRow` at column `cursorColumn` (or after the last row) */
  draw(rows, cursorRow = rows.length - 1, cursorColumn = null) {
    this.erase();
    stdout.write(rows.join('\n'));
    const up = rows.length - 1 - cursorRow;
    if (cursorColumn === null) stdout.write(up > 0 ? `\x1b[${up}A` : '');
    else stdout.write(`${up > 0 ? `\x1b[${up}A` : ''}\r${cursorColumn > 0 ? `\x1b[${cursorColumn}C` : ''}`);
    this.drawn = { up: cursorRow };
  }

  /** Removes the drawn block, leaving the cursor at the start of its first row */
  erase() {
    if (!this.drawn) return;
    stdout.write(`${this.drawn.up > 0 ? `\x1b[${this.drawn.up}A` : ''}\r\x1b[J`);
    this.drawn = null;
  }

  /** Prints lines above the box (or picker) and draws it again below them */
  note(text) {
    this.erase();
    stdout.write(`${text}\n`);
    this.redraw?.();
  }

  // ---- the message box
  /**
   * Edits your message until you press Enter. Resolves with { text }, or { exit: true } (Ctrl+C on an empty box,
   * Ctrl+D), or { clear: true } (Ctrl+L). `status()` gives the status line ({ left, right }). onModeKey runs on
   * Shift+Tab: it returns the workspace to show, or an object to finish with (it gets `draft`, what you had typed,
   * which `draft` puts back in the box next time).
   */
  read({ workspace, status, onModeKey, draft = '' }) {
    this.workspace = workspace;
    this.text = draft;
    this.cursor = draft.length;
    this.menuIndex = 0;
    this.historyIndex = this.history.length;
    const hint = HINTS[Math.floor(Math.random() * HINTS.length)];
    stdout.write('\r');
    this.redraw = () => this.renderBox(hint, status);
    this.redraw();
    return new Promise((resolve) => {
      const finish = (result) => {
        this.erase();
        this.redraw = null;
        this.handler = null;
        resolve(result);
      };
      this.handler = ({ key, paste }) => {
        const menu = this.menu();
        if (paste !== undefined) this.insert(paste.replace(/\r\n?/g, '\n').replace(/\t/g, '  '));
        else if (key === '\r') {
          if (menu.length && this.text.trim() !== menu[this.menuIndex][0]) {
            // Enter on the command menu runs the highlighted command; one that needs more text (/plan <task>) waits
            // for it instead
            const [name, , command] = menu[this.menuIndex];
            this.text = command.args ? `${name} ` : name;
            this.cursor = this.text.length;
            if (command.args) {
              this.menuIndex = 0;
              this.redraw();
              return;
            }
          }
          if (this.text[this.cursor - 1] === '\\') {
            // a \ right before Enter makes a new line instead of sending
            this.text = `${this.text.slice(0, this.cursor - 1)}\n${this.text.slice(this.cursor)}`;
          } else if (this.text.trim()) {
            const text = this.text.trim();
            if (this.history.at(-1) !== text) this.history.push(text);
            this.erase();
            this.printSent(text);
            return finish({ text });
          }
        } else if (key === '\n') this.insert('\n');
        else if (key === '\x03') {
          if (!this.text) return finish({ exit: true });
          this.text = '';
          this.cursor = 0;
        } else if (key === '\x04') {
          if (!this.text) return finish({ exit: true });
          this.text = this.text.slice(0, this.cursor) + this.text.slice(this.cursor + 1);
        } else if (key === '\x0c') return finish({ clear: true });
        else if (key === '\x1b[Z') {
          const next = onModeKey?.();
          if (next && typeof next === 'object') return finish({ ...next, draft: this.text });
          if (next) this.workspace = next;
        } else if (key === '\x7f' || key === '\b') {
          if (this.cursor > 0) {
            this.text = this.text.slice(0, this.cursor - 1) + this.text.slice(this.cursor);
            this.cursor--;
          }
        } else if (key === '\x1b[3~') this.text = this.text.slice(0, this.cursor) + this.text.slice(this.cursor + 1);
        else if (key === '\x1b[D') this.cursor = Math.max(0, this.cursor - 1);
        else if (key === '\x1b[C') this.cursor = Math.min(this.text.length, this.cursor + 1);
        else if (key === '\x1bb' || key === '\x1b[1;3D' || key === '\x1b[1;5D') this.cursor = this.wordStart();
        else if (key === '\x1bf' || key === '\x1b[1;3C' || key === '\x1b[1;5C') this.cursor = this.wordEnd();
        else if (['\x01', '\x1b[H', '\x1b[1~', '\x1bOH'].includes(key)) this.cursor = this.text.lastIndexOf('\n', this.cursor - 1) + 1;
        else if (['\x05', '\x1b[F', '\x1b[4~', '\x1bOF'].includes(key)) {
          const end = this.text.indexOf('\n', this.cursor);
          this.cursor = end < 0 ? this.text.length : end;
        } else if (key === '\x15') {
          const start = this.text.lastIndexOf('\n', this.cursor - 1) + 1;
          this.text = this.text.slice(0, start) + this.text.slice(this.cursor);
          this.cursor = start;
        } else if (key === '\x0b') {
          const end = this.text.indexOf('\n', this.cursor);
          this.text = this.text.slice(0, this.cursor) + (end < 0 ? '' : this.text.slice(end));
        } else if (key === '\x17') {
          const start = this.wordStart();
          this.text = this.text.slice(0, start) + this.text.slice(this.cursor);
          this.cursor = start;
        } else if (key === '\x1b[A' || key === '\x1b[B') {
          const step = key === '\x1b[A' ? -1 : 1;
          if (menu.length) this.menuIndex = (this.menuIndex + step + menu.length) % menu.length;
          else this.upDown(step);
        } else if (key === '\t') {
          if (menu.length) {
            this.text = `${menu[this.menuIndex][0]} `;
            this.cursor = this.text.length;
          }
        } else if (key === '\x1b') {
          this.text = '';
          this.cursor = 0;
        } else if (key && !key.startsWith('\x1b') && key >= ' ' && key !== '\x7f') this.insert(key);
        if (this.menuIndex >= this.menu().length) this.menuIndex = 0;
        this.redraw();
      };
      this.flush(this.handler);
    });
  }

  /** The commands that match what you've typed after /, best first (letters in order: /ec finds /explain-code) */
  menu() {
    if (!this.text.startsWith('/') || /\s/.test(this.text)) return [];
    // a command typed in full comes first, so /mode isn't taken for /model
    const matches = filterCommands(
      COMMANDS.map((item) => item[2]),
      this.text.slice(1),
    ).map(({ command }) => COMMANDS.find((item) => item[2] === command));
    return matches.sort((a, b) => Number(b[0] === this.text) - Number(a[0] === this.text));
  }

  insert(text) {
    this.text = this.text.slice(0, this.cursor) + text + this.text.slice(this.cursor);
    this.cursor += text.length;
    this.menuIndex = 0;
  }

  wordStart() {
    let index = this.cursor;
    while (index > 0 && /\s/.test(this.text[index - 1])) index--;
    while (index > 0 && !/\s/.test(this.text[index - 1])) index--;
    return index;
  }

  wordEnd() {
    let index = this.cursor;
    while (index < this.text.length && /\s/.test(this.text[index])) index++;
    while (index < this.text.length && !/\s/.test(this.text[index])) index++;
    return index;
  }

  /** Up and Down move between the lines of your message, or through the messages you sent before */
  upDown(step) {
    const lineStart = this.text.lastIndexOf('\n', this.cursor - 1) + 1;
    const column = this.cursor - lineStart;
    if (step < 0 && lineStart > 0) {
      const previousStart = this.text.lastIndexOf('\n', lineStart - 2) + 1;
      this.cursor = Math.min(previousStart + column, lineStart - 1);
      return;
    }
    const lineEnd = this.text.indexOf('\n', this.cursor);
    if (step > 0 && lineEnd >= 0) {
      const nextEnd = this.text.indexOf('\n', lineEnd + 1);
      this.cursor = Math.min(lineEnd + 1 + column, nextEnd < 0 ? this.text.length : nextEnd);
      return;
    }
    const index = this.historyIndex + step;
    if (index < 0 || index > this.history.length) return;
    this.historyIndex = index;
    this.text = this.history[index] ?? '';
    this.cursor = this.text.length;
  }

  /** Your message as screen rows (wrapped to the window), and where the cursor goes */
  layout(width) {
    const room = width - 3;
    const rows = [];
    let cursorRow = 0;
    let cursorColumn = 2;
    let offset = 0;
    const lines = this.text.split('\n');
    lines.forEach((line, lineIndex) => {
      const pieces = line.length ? line.match(new RegExp(`[\\s\\S]{1,${room}}`, 'g')) : [''];
      pieces.forEach((piece, pieceIndex) => {
        const start = offset + pieceIndex * room;
        const last = pieceIndex === pieces.length - 1;
        if (this.cursor >= start && (this.cursor < start + piece.length || (last && this.cursor <= start + piece.length))) {
          cursorRow = rows.length;
          cursorColumn = 2 + (this.cursor - start);
        }
        rows.push(`${lineIndex === 0 && pieceIndex === 0 ? accentFor(this.workspace)('❯') : ' '} ${piece}`);
      });
      offset += line.length + 1;
    });
    return { rows, cursorRow, cursorColumn };
  }

  renderBox(hint, status) {
    const width = columns();
    const rule = dim('─'.repeat(width - 1));
    const { rows, cursorRow, cursorColumn } = this.layout(width);
    if (!this.text) rows[0] = `${accentFor(this.workspace)('❯')} ${dim(hint)}`;
    const below = [];
    const menu = this.menu();
    if (menu.length) {
      // the command menu, in place of the status line: 10 rows at most, moving along with the highlighted one
      const first = Math.max(0, Math.min(this.menuIndex - 9, menu.length - 10));
      menu.slice(first, first + 10).forEach(([name, description, command], row) => {
        const index = first + row;
        const line = `${`${name}${command.args ? ` ${command.args}` : ''}`.padEnd(24)}${description}`;
        below.push(index === this.menuIndex ? `  ${accentFor(this.workspace)(fit(line, width - 3))}` : `  ${dim(fit(line, width - 3))}`);
      });
    } else if (this.text.startsWith('/') && !/\s/.test(this.text)) below.push(dim('  No command like that. Type / to see them all.'));
    else {
      const { left, right } = status();
      const gap = width - 1 - visibleLength(left) - visibleLength(right);
      below.push(gap >= 2 ? `${left}${' '.repeat(gap)}${dim(right)}` : fit(left, width - 1));
    }
    this.draw([rule, ...rows, rule, ...below], 1 + cursorRow, cursorColumn);
  }

  /** Your sent message stays on screen, above Jarvis's answer */
  printSent(text) {
    const lines = text.split('\n');
    stdout.write(`${lines.map((line, index) => `${index === 0 ? dim('❯') : ' '} ${line}`).join('\n')}\n\n`);
  }

  // ---- pickers
  /**
   * A list to choose from: ↑ ↓ or a number, then Enter. Resolves with the chosen index, or null for Esc / Ctrl+C.
   * options: [{ label, detail }]
   */
  choose({ title, options, initial = 0, accent = mint }) {
    let index = initial;
    this.queue = []; // keys typed before the question appeared never answer it
    stdout.write('\r');
    const render = () => {
      const width = columns();
      const rows = wrap(title, width - 1).map((row) => bold(row)); // a long question wraps; it's never cut off
      options.forEach((option, number) => {
        const marker = number === index ? accent('❯') : ' ';
        const label = `${number + 1}. ${option.label}`;
        const text = `${marker} ${number === index ? accent(label) : label}${option.detail ? dim(`  ${option.detail}`) : ''}`;
        rows.push(fit(text, width - 1));
      });
      rows.push(dim('↑ ↓ to move · Enter to choose · Esc to cancel'));
      this.draw(rows);
    };
    this.redraw = render;
    render();
    return new Promise((resolve) => {
      const finish = (choice) => {
        this.erase();
        this.redraw = null;
        this.handler = null;
        if (choice !== null) stdout.write(`${dim('  ↳')} ${options[choice].label}\n`);
        resolve(choice);
      };
      this.handler = ({ key }) => {
        if (!key) return;
        if (key === '\x1b[A') index = (index - 1 + options.length) % options.length;
        else if (key === '\x1b[B') index = (index + 1) % options.length;
        else if (key === '\r') return finish(index);
        else if (key === '\x1b' || key === '\x03') return finish(null);
        else if (/^[1-9]$/.test(key) && Number(key) <= options.length) return finish(Number(key) - 1);
        render();
      };
    });
  }
}

// ---- while Jarvis thinks or waits
export function spinner(workspace, label = 'Thinking…') {
  if (!stdout.isTTY) return { stop: () => undefined, update: () => undefined };
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  const accent = accentFor(workspace);
  const started = Date.now();
  let text = label;
  let index = 0;
  const draw = () => {
    const seconds = Math.floor((Date.now() - started) / 1000);
    stdout.write(`\r\x1b[2K${accent(frames[index++ % frames.length])} ${dim(fit(`${text} (${seconds}s · esc to stop)`, columns() - 4))}`);
  };
  draw();
  const timer = setInterval(draw, 100);
  let stopped = false;
  return {
    update(next) {
      text = next;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      stdout.write('\r\x1b[2K');
    },
  };
}

// ---- Jarvis's answer, formatted as it arrives: one line at a time
const inline = (text) =>
  text
    .replace(/`([^`\n]+)`/g, (_, code) => codeText(code))
    .replace(/\*\*([^*\n]+)\*\*/g, (_, strong) => bold(strong));

/** Breaks text into rows that fit `width`, counting only visible characters */
function wrap(text, width) {
  const rows = [];
  let row = '';
  for (const word of text.split(/(?<=\s)/)) {
    if (row && visibleLength(row + word.trimEnd()) > width) {
      rows.push(row.trimEnd());
      row = '';
    }
    let rest = word;
    while (visibleLength(rest) > width) {
      rows.push(rest.slice(0, width));
      rest = rest.slice(width);
    }
    row += rest;
  }
  rows.push(row.trimEnd());
  return rows;
}

export class AnswerWriter {
  constructor(workspace) {
    this.accent = accentFor(workspace);
    this.pending = '';
    this.inCode = false;
    this.first = true;
    this.wroteAnything = false;
  }

  prefix() {
    if (this.first) {
      this.first = false;
      return `${this.accent('●')} `;
    }
    return '  ';
  }

  write(chunk) {
    this.pending += plain(chunk.replaceAll('\r', ''));
    let newline;
    while ((newline = this.pending.indexOf('\n')) >= 0) {
      this.line(this.pending.slice(0, newline));
      this.pending = this.pending.slice(newline + 1);
    }
    // a long paragraph shows row by row while it's written, not only when it ends
    const width = columns() - 3;
    if (!this.inCode && !this.pending.trimStart().startsWith('```') && this.pending.length > width * 2) {
      const rows = wrap(this.pending, width);
      const done = rows.slice(0, -1);
      for (const row of done) this.emit(inline(row));
      let consumed = 0;
      for (const row of done) consumed = this.pending.indexOf(row, consumed) + row.length;
      this.pending = this.pending.slice(consumed).trimStart();
    }
  }

  end() {
    if (this.pending) this.line(this.pending);
    this.pending = '';
    if (this.inCode) this.emit(dim('╰─'));
    this.inCode = false;
  }

  emit(text) {
    stdout.write(`${this.prefix()}${text}\n`);
    this.wroteAnything = true;
  }

  line(raw) {
    const width = columns() - 3;
    const fence = /^\s*```(.*)$/.exec(raw);
    if (fence) {
      this.inCode = !this.inCode;
      this.emit(dim(this.inCode ? `╭─ ${fence[1].trim() || 'code'}` : '╰─'));
      return;
    }
    if (this.inCode) {
      this.emit(`${dim('│')} ${codeText(raw)}`);
      return;
    }
    if (!raw.trim()) {
      if (this.wroteAnything) stdout.write('\n');
      return;
    }
    let text = raw;
    const heading = /^#{1,6}\s+(.*)$/.exec(text);
    if (heading) text = bold(inline(heading[1]));
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(text)) text = dim('─'.repeat(Math.min(width, 24)));
    else {
      const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(text);
      const quote = /^\s*>\s?(.*)$/.exec(text);
      if (bullet) text = `${bullet[1]}• ${inline(bullet[2])}`;
      else if (quote) text = `${dim('│')} ${inline(quote[1])}`;
      else text = inline(text);
    }
    for (const row of wrap(text, width)) this.emit(row);
  }
}

/** A change as coloured lines: removed in red, added in green, with a little unchanged context around it */
export function diffLines(oldText, newText, limit = 60) {
  // a file's last newline isn't a line of its own
  const oldLines = oldText ? oldText.replace(/\n$/, '').split('\n') : [];
  const newLines = newText.replace(/\n$/, '').split('\n');
  let head = 0;
  while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) head++;
  let tail = 0;
  while (tail < oldLines.length - head && tail < newLines.length - head && oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]) tail++;
  const out = [];
  const width = columns() - 8;
  const shown = (line) => fit(plain(line.replace(/\r$/, '')), width); // \r at the end is how Windows ends a line
  oldLines.slice(Math.max(0, head - 2), head).forEach((line) => out.push(dim(`    ${shown(line)}`)));
  const removed = oldLines.slice(head, oldLines.length - tail);
  const added = newLines.slice(head, newLines.length - tail);
  removed.slice(0, limit).forEach((line) => out.push(red(`  − ${shown(line)}`)));
  if (removed.length > limit) out.push(dim(`    …${removed.length - limit} more removed`));
  added.slice(0, limit).forEach((line) => out.push(green(`  + ${shown(line)}`)));
  if (added.length > limit) out.push(dim(`    …${added.length - limit} more added`));
  oldLines.slice(oldLines.length - tail, oldLines.length - tail + 2).forEach((line) => out.push(dim(`    ${shown(line)}`)));
  return out.join('\n');
}
