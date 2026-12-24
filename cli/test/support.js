// Runs the terminal's real Jarvis Code on a throwaway folder, the way a step from Jarvis does
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { CodeSession } from '../lib/agent.js';

/**
 * A folder holding these files ("src/app.js": text or bytes), deleted after the test. Jarvis Code starts in `folder`
 * inside it, after `before` ran with the folder's path, in this `mode`. `ask` answers its questions: 0 is Yes, and the
 * last option is No.
 */
export function project(t, files, { folder = '.', before = () => {}, mode = 'acceptEdits', ask } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jarvis-code-test-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), data);
  }
  before(root);
  const ui = { choose: async ({ options }) => ask(options), whileBusy() {} };
  const session = new CodeSession({ root: join(root, folder), api: null, ui, getMode: () => mode, setMode() {} });
  let printed = '';
  return {
    root,
    /** What Jarvis is told when it uses a tool */
    async use(name, args) {
      const { result, text } = await screen(() => session.runTool({ name, arguments: JSON.stringify(args) }));
      printed += text;
      return result;
    },
    /** What the terminal has printed so far */
    printed: () => printed,
  };
}

/** Runs this and gives its result, and the text it would print in the terminal */
export async function screen(run) {
  const write = process.stdout.write;
  let text = '';
  // only text: the test runner reports its results over the same output, as bytes
  process.stdout.write = (data, ...rest) => {
    if (typeof data !== 'string') return write.call(process.stdout, data, ...rest);
    text += data;
    return true;
  };
  try {
    return { result: await run(), text };
  } finally {
    process.stdout.write = write;
  }
}
