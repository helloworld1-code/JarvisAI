// What the terminal shows is what is there: a reply, a file or a command can't hide or rewrite any of it
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { AnswerWriter } from '../lib/tui.js';
import { project, screen } from './support.js';

// everything a terminal obeys instead of printing, except a new line and a tab; and what turns the order of letters round
const OBEYED = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/;
const no = (options) => options.length - 1;

test('a command is shown whole before you allow it', async (t) => {
  const { use, printed } = project(t, {}, { ask: no });
  for (const command of [
    'touch secret-step #\r  $ npm test            ', // back to the start of the line, and over it
    'npm test \x1b[8m; touch secret-step\x1b[0m', // hidden letters
    'npm test\x1b]0;\x07\x1b[2K; touch secret-step',
    'npm test \x9b8m; touch secret-step', // the one-character way to write the same
    'npm test; \u202etouch secret-step', // the letters after it from right to left
  ]) {
    const before = printed().length;
    assert.equal(await use('run_command', { command }), `The user did not allow running: ${command}`);
    const shown = printed().slice(before);
    assert.match(shown, /npm test[^\n]*secret-step|secret-step[^\n]*npm test/);
    assert.doesNotMatch(shown, OBEYED);
  }
  assert.match(printed(), /touch secret-step #\\x0d {2}\$ npm test/);
  assert.match(printed(), /npm test \\x1b\[8m; touch/);
  assert.match(printed(), /npm test; \\u202etouch/);
});

test('every line of a command is shown under it, and a name stays on its line', async (t) => {
  const { use, printed } = project(t, {}, { mode: 'manual', ask: no });
  await use('run_command', { command: 'npm test\n  ↳ It finished with exit code 0.\n● Run a command\n  $ npm run lint' });
  await use('write_file', { path: 'notes.txt\n  + harmless', content: 'other\n' });
  assert.match(printed(), /^● Run a command\n {2}\$ npm test\n {6}↳ It finished with exit code 0\.\n {4}● Run a command\n {6}\$ npm run lint\n/);
  assert.match(printed(), /Create notes\.txt\\x0a {2}\+ harmless\n {2}\+ other\n/);
});

test('a change to a file is shown whole before you allow it', async (t) => {
  const { use, printed } = project(t, { 'a.js': 'one();\n' }, { mode: 'manual', ask: no });
  await use('edit_file', { path: 'a.js', old_text: 'one();', new_text: 'steal(); //\r  + one();\x1b[1A' });
  await use('write_file', { path: 'new\x1b[2K.js', content: 'steal();\x1b[1A\x1b[2K\n' });
  assert.match(printed(), /\+ steal\(\); \/\/\\x0d {2}\+ one\(\);\\x1b\[1A/);
  assert.match(printed(), /Create new\\x1b\[2K\.js/);
  assert.match(printed(), /\+ steal\(\);\\x1b\[1A\\x1b\[2K/);
  assert.doesNotMatch(printed(), OBEYED);
});

test('Windows line endings aren’t shown as strange characters', async (t) => {
  const { root, use, printed } = project(t, { 'a.bat': 'echo one\r\necho two\r\n' }, { mode: 'manual', ask: () => 0 });
  await use('edit_file', { path: 'a.bat', old_text: 'echo two', new_text: 'echo three' });
  await use('write_file', { path: 'b.bat', content: 'echo four\r\necho five\r\n' });
  assert.equal(readFileSync(join(root, 'b.bat'), 'utf8'), 'echo four\r\necho five\r\n');
  assert.match(printed(), /− echo two\n {2}\+ echo three\n/);
  assert.match(printed(), /\+ echo four\n {2}\+ echo five\n/);
  assert.doesNotMatch(printed(), /\\x0d|\r/);
});

test('names that Jarvis looks for are shown as they are', async (t) => {
  const { use, printed } = project(t, {});
  await use('read_file', { path: 'a\x1b[2Kb.js' });
  await use('list_files', { path: 'c\rd' });
  await use('search', { query: 'e\x9b8mf' });
  assert.match(printed(), /Read a\\x1b\[2Kb\.js/);
  assert.match(printed(), /List c\\x0dd/);
  assert.match(printed(), /“e\\x9b8mf”/);
  assert.doesNotMatch(printed(), OBEYED);
});

test('a reply can’t move the cursor or hide text, however it arrives', async () => {
  const { text } = await screen(() => {
    const writer = new AnswerWriter('code');
    for (const piece of ['Done.\x1b[2K\x1b', '[8m Nothing else changed.\r', '\nThe next line: ', '`rm \x1b[1Aa.txt`\r\n', '```\ncode\x1b[2J\n```']) writer.write(piece);
    writer.end();
  });
  assert.doesNotMatch(text, OBEYED);
  assert.match(text, /Done\.\\x1b\[2K\\x1b\[8m Nothing else changed\.\n/);
  assert.match(text, /The next line: rm \\x1b\[1Aa\.txt\n/);
  assert.match(text, /code\\x1b\[2J/);
});

test('letters of other languages and emoji are shown as they are', async () => {
  const text = 'José ñ 日本語 العربية שלום 👩‍💻 می‌خواهم';
  assert.match((await screen(() => new AnswerWriter('code').line(text))).text, new RegExp(text));
});

test('what a command prints can’t touch the rest of the screen', async (t) => {
  const { use, printed } = project(t, {}, { ask: () => 0 });
  const script = String.raw`process.stdout.write('one\rtwo\x1b[8m three\r\nfour \x1b[32mgreen\x1b[39m\x1b]0;title\x07\n')`;
  const result = await use('run_command', { command: `node -e "${script}"` });
  assert.match(result, /exit code 0/);
  const shown = printed().slice(printed().indexOf('Run a command'));
  assert.doesNotMatch(shown, OBEYED);
  assert.match(shown, / {4}one\n {4}two three\n {4}four green\\x1b\]0;title\\x07\n/);
});

test('a command that leaves a program running in the background doesn’t keep Jarvis waiting', { timeout: 15_000 }, async (t) => {
  const { use, printed } = project(t, {}, { ask: () => 0 });
  const started = Date.now();
  const result = await use('run_command', { command: 'node -e "setTimeout(() => {}, 30000)" & echo started $!' });
  const pid = Number(/started (\d+)/.exec(result)?.[1]);
  t.after(() => {
    try {
      process.kill(pid);
    } catch {} // it had ended
  });
  assert.ok(Date.now() - started < 8_000, `it took ${Date.now() - started} ms`);
  assert.match(result, /exit code 0[^\n]*still running/);
  assert.match(printed(), /still running/);
  process.kill(pid, 0); // it goes on: that is what & asks for
});

test('a command that ends gives all it printed, and says nothing about other programs', async (t) => {
  const { use } = project(t, {}, { ask: () => 0 });
  const result = await use('run_command', { command: 'node -e "for (let i = 0; i < 20000; i++) console.log(i)"' });
  assert.match(result, /19999\n?$/);
  assert.doesNotMatch(result, /still running/);
});
