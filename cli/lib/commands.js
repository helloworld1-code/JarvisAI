// The "/" commands: one list shared by the website, the phone and desktop apps, and this terminal app. Plain data
// (no code that runs a command): each place reads the commands meant for it and runs them its own way. The app
// imports this file from src/lib/commands.ts, so keep it plain ESM with no imports.
//
// name: what you type after "/"; args: a hint for what follows it ("<title>"), for commands that take text
// group: 'Chat' | 'Code' | 'Conversation' | 'App' (the headings of the menu)
// type: 'action' runs at once; 'picker' opens a list to choose from; 'prompt' fills in (app) or sends (terminal) a
//   ready-made message; 'argument' waits for the text you type after it
// sides: where it applies, 'chat' (Jarvis Chat) and/or 'code' (Jarvis Code)
// devices: where it exists, 'web' (the website), 'desktop' (the desktop app), 'phone' (the Android app),
//   'terminal' (this app)
// confirm: asks before it runs (it can't be taken back)
// terminalDescription: what it does in the terminal, when that differs from the app
// prompt: the message a 'prompt' command writes; {args} is replaced by what you type after the command

const APP = ['web', 'desktop', 'phone'];
const EVERYWHERE = ['web', 'desktop', 'phone', 'terminal'];
const BOTH = ['chat', 'code'];

/** @type {import('./commands').Command[]} */
export const COMMAND_REGISTRY = [
  // ---- Chat
  { name: 'model', group: 'Chat', type: 'picker', description: 'Choose the AI model', sides: BOTH, devices: EVERYWHERE },
  { name: 'voice', group: 'Chat', type: 'action', description: 'Start voice mode', sides: BOTH, devices: APP },
  { name: 'file', group: 'Chat', type: 'action', description: 'Attach a file', sides: BOTH, devices: APP },
  { name: 'image', group: 'Chat', type: 'action', description: 'Attach photos', sides: ['chat'], devices: APP },
  {
    name: 'search',
    args: '<query>',
    group: 'Chat',
    type: 'argument',
    description: 'Search the web (opens Google)',
    sides: BOTH,
    devices: APP,
  },
  { name: 'save', group: 'Chat', type: 'action', description: 'Save the last reply to your Library', sides: BOTH, devices: APP },
  { name: 'library', group: 'Chat', type: 'action', description: 'Open your Library', sides: BOTH, devices: APP },
  {
    name: 'summarize',
    group: 'Chat',
    type: 'prompt',
    description: 'Summarize this conversation',
    sides: BOTH,
    devices: EVERYWHERE,
    prompt: 'Summarize this conversation so far in a few short points.',
  },
  {
    name: 'explain',
    group: 'Chat',
    type: 'prompt',
    description: 'Explain the last reply more simply',
    sides: BOTH,
    devices: EVERYWHERE,
    prompt: 'Explain your last reply in simpler words, step by step.',
  },
  {
    name: 'translate',
    args: '<language>',
    group: 'Chat',
    type: 'prompt',
    description: 'Translate the last reply',
    sides: BOTH,
    devices: EVERYWHERE,
    prompt: 'Translate your last reply into {args}',
  },

  // ---- Code
  { name: 'open', group: 'Code', type: 'action', description: 'Open a project folder', sides: ['code'], devices: ['web', 'desktop'] },
  { name: 'mode', group: 'Code', type: 'picker', description: 'Choose how much Jarvis Code asks first', sides: ['code'], devices: EVERYWHERE },
  {
    name: 'plan',
    args: '<task>',
    group: 'Code',
    type: 'argument',
    description: 'Plan a task first, changing nothing',
    sides: ['code'],
    devices: ['web', 'desktop', 'terminal'],
  },
  { name: 'files', group: 'Code', type: 'action', description: 'Show the files in the folder', sides: ['code'], devices: ['web', 'desktop'] },
  { name: 'changes', group: 'Code', type: 'action', description: 'Show the files Jarvis changed', sides: ['code'], devices: APP },
  {
    name: 'undo',
    group: 'Code',
    type: 'action',
    description: "Undo Jarvis's last changes",
    sides: ['code'],
    devices: ['web', 'desktop'],
    confirm: true,
  },
  {
    name: 'review',
    group: 'Code',
    type: 'prompt',
    description: 'Review the code for problems',
    sides: ['code'],
    devices: EVERYWHERE,
    prompt:
      "Review this code for bugs, unclear parts and security problems. List what you find, most important first, and don't change anything yet.",
  },
  {
    name: 'test',
    group: 'Code',
    type: 'prompt',
    description: 'Write tests for the latest changes',
    sides: ['code'],
    devices: EVERYWHERE,
    prompt: "Write tests for the code you just changed, in the style of the project's existing tests.",
  },
  {
    name: 'explain-code',
    group: 'Code',
    type: 'prompt',
    description: 'Explain how this code works',
    sides: ['code'],
    devices: EVERYWHERE,
    prompt: 'Explain how this code works: what each part does and how the parts fit together.',
  },

  // ---- Conversation
  { name: 'new', group: 'Conversation', type: 'action', description: 'Start a new chat', sides: BOTH, devices: EVERYWHERE },
  { name: 'chat', group: 'Conversation', type: 'action', description: 'Switch to Jarvis Chat', sides: ['code'], devices: EVERYWHERE },
  {
    name: 'code',
    group: 'Conversation',
    type: 'action',
    description: 'Switch to Jarvis Code',
    terminalDescription: 'Work on the files in this folder (Jarvis Code)',
    sides: ['chat'],
    devices: EVERYWHERE,
  },
  { name: 'branch', group: 'Conversation', type: 'action', description: 'Continue from the last reply in a new chat', sides: BOTH, devices: APP },
  { name: 'rename', args: '<title>', group: 'Conversation', type: 'argument', description: 'Rename this chat', sides: BOTH, devices: APP },
  { name: 'project', group: 'Conversation', type: 'picker', description: 'Open your projects', sides: BOTH, devices: APP },
  {
    name: 'clear',
    group: 'Conversation',
    type: 'action',
    description: 'Clear this chat and start a new one',
    terminalDescription: 'Clear the screen',
    sides: BOTH,
    devices: EVERYWHERE,
    confirm: true,
  },
  { name: 'delete', group: 'Conversation', type: 'action', description: 'Delete this chat', sides: BOTH, devices: APP, confirm: true },

  // ---- App
  {
    name: 'help',
    group: 'App',
    type: 'action',
    description: 'Show all commands',
    terminalDescription: 'Show the commands and keys',
    sides: BOTH,
    devices: EVERYWHERE,
  },
  { name: 'settings', group: 'App', type: 'action', description: 'Open Settings', sides: BOTH, devices: APP },
  { name: 'theme', group: 'App', type: 'action', description: 'Change light or dark mode (Settings)', sides: BOTH, devices: APP },
  {
    name: 'usage',
    group: 'App',
    type: 'action',
    description: 'See how much of your limit is left',
    terminalDescription: 'See how much of your 5-hour limit is left',
    sides: BOTH,
    devices: EVERYWHERE,
  },
  { name: 'logout', group: 'App', type: 'action', description: 'Sign out of Jarvis in this terminal', sides: BOTH, devices: ['terminal'] },
  { name: 'exit', group: 'App', type: 'action', description: 'Quit (or press Ctrl+C)', sides: BOTH, devices: ['terminal'] },
];

export const COMMAND_GROUPS = ['Chat', 'Code', 'Conversation', 'App'];

/** The commands that exist on a device (and, if given, apply to a side), in the registry's order */
export function commandsFor(device, side) {
  return COMMAND_REGISTRY.filter((command) => command.devices.includes(device) && (!side || command.sides.includes(side)));
}

/** The command called `name` (without its "/"), if there is one */
export function findCommand(name) {
  return COMMAND_REGISTRY.find((command) => command.name === name);
}

/** What a device says the command does */
export function describeCommand(command, device) {
  return (device === 'terminal' && command.terminalDescription) || command.description;
}

/** A prompt command's message, with what you typed after it in place of {args} */
export function commandPrompt(command, args = '') {
  return (command.prompt ?? '').replace('{args}', args.trim()).trim();
}

/** Splits "/rename My chat" into { name: 'rename', args: 'My chat' }; null if the text isn't a "/" command */
export function parseCommandLine(text) {
  const match = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(text.trim());
  return match ? { name: match[1].toLowerCase(), args: (match[2] ?? '').trim() } : null;
}

/**
 * How well `query` matches a command's name, letters in order (fuzzy): null for no match, otherwise a score (higher
 * is better) and the positions of the matched letters, for bold. A name that starts with the query ranks first.
 */
export function matchCommand(name, query) {
  const q = query.toLowerCase();
  if (!q) return { score: 0, positions: [] };
  if (name.startsWith(q)) return { score: 1000 - name.length, positions: [...q].map((_, index) => index) };
  const positions = [];
  let from = 0;
  for (const letter of q) {
    const index = name.indexOf(letter, from);
    if (index < 0) return null;
    positions.push(index);
    from = index + 1;
  }
  // letters close together, early in the name or at the start of a word ("ec": explain-code) score higher
  const spread = positions[positions.length - 1] - positions[0];
  const wordStarts = positions.filter((index) => index === 0 || name[index - 1] === '-').length;
  return { score: 500 - spread * 10 - positions[0] - name.length + wordStarts * 40, positions };
}

/** The commands that match `query`, best first (all of them, in the registry's order, for an empty query) */
export function filterCommands(commands, query) {
  if (!query) return commands.map((command) => ({ command, positions: [] }));
  return commands
    .map((command) => ({ command, match: matchCommand(command.name, query) }))
    .filter((item) => item.match)
    .sort((a, b) => b.match.score - a.match.score)
    .map(({ command, match }) => ({ command, positions: match.positions }));
}
