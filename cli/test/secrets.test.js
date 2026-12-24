// Jarvis Code in the terminal never opens secret files
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { ABOUT_KEYS, KEYS_INSIDE, ORDINARY, OTHER_SPELLINGS, SECRET } from './secret-examples.js';
import { project } from './support.js';

const files = (paths) => Object.fromEntries(paths.map((path) => [path, 'findme=1\n']));
const git = (folder, ...words) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...words], { cwd: folder });
/** Saves every file in the folder in a new Git project, the secret ones included */
const saveInGit = (folder) => ['init -q', 'add -f .', 'commit -qm First'].forEach((words) => git(folder, ...words.split(' ')));

test('secret files are refused, whatever Jarvis wants to do with them', async (t) => {
  const { root, use } = project(t, files(SECRET));
  const opened = [];
  for (const path of SECRET) {
    const answers = [
      await use('read_file', { path }),
      await use('edit_file', { path, old_text: 'findme=1', new_text: 'findme=2' }),
      await use('write_file', { path, content: 'x' }),
    ];
    if (!answers.every((answer) => /off limits/.test(answer)) || readFileSync(join(root, path), 'utf8') !== 'findme=1\n') opened.push(path);
  }
  assert.deepEqual(opened, []);
});

test('a search never shows what is in them', async (t) => {
  const { use } = project(t, { ...files(SECRET), 'src/app.ts': 'findme=1\n' });
  assert.equal(await use('search', { query: 'findme' }), '1 match for "findme":\nsrc/app.ts:1: findme=1');
  assert.doesNotMatch(await use('list_files', {}), /\.(ssh|aws|git|envs)\//);
});

test('ordinary files with similar names still open', async (t) => {
  const { use } = project(t, files(ORDINARY));
  const refused = [];
  for (const path of ORDINARY) if (!(await use('read_file', { path })).includes('findme=1')) refused.push(path);
  assert.deepEqual(refused, []);
  assert.equal(await use('list_files', { path: 'src/credentials' }), 'src/credentials:\nindex.ts');
  // (a search shows 40 matches at most)
  for (const some of [ORDINARY.slice(0, 30), ORDINARY.slice(30)]) {
    assert.match(await project(t, files(some)).use('search', { query: 'findme' }), new RegExp(`^${some.length} match`));
  }
  assert.match(await use('search', { query: 'findme', path: 'src/credentials' }), /^1 match /);
  assert.equal(await use('write_file', { path: 'src/credentials/new.ts', content: 'x' }), 'Created src/credentials/new.ts.');
});

test('a link or another spelling doesn’t get around it', async (t) => {
  const { root, use } = project(t, files(['.env', 'config/.env', '.ssh/known_hosts']), {
    before: (folder) => symlinkSync('../.env', join(folder, 'config/local')),
  });
  for (const path of ['config/local', ...OTHER_SPELLINGS]) {
    assert.match(await use('read_file', { path }), /off limits/, path);
    assert.match(await use('write_file', { path, content: 'x' }), /off limits/, path);
  }
  assert.equal(readFileSync(join(root, '.env'), 'utf8'), 'findme=1\n');
});

test('a link to something that isn’t there is refused: a new file would be made where it leads', async (t) => {
  const { root, use } = project(t, { 'shop/a.txt': 'findme=1\n' }, {
    folder: 'shop',
    before: (folder) => {
      symlinkSync('../outside.txt', join(folder, 'shop/out'));
      symlinkSync('.env', join(folder, 'shop/conf'));
      symlinkSync('../nowhere', join(folder, 'shop/docs'));
    },
  });
  for (const path of ['out', 'conf', 'docs/new.md']) assert.match(await use('write_file', { path, content: 'x' }), /goes through a link/, path);
  for (const path of ['outside.txt', 'shop/.env', 'nowhere']) assert.equal(existsSync(join(root, path)), false, path);
});

test('nor does starting Jarvis in a folder of secrets', async (t) => {
  const { use } = project(t, files(['.aws/config']), { folder: '.aws' });
  assert.match(await use('read_file', { path: 'config' }), /off limits/);
  assert.match(await use('search', { query: 'findme' }), /off limits/);
});

test('Auto asks before a command that could print one', async (t) => {
  const asked = [];
  const { use } = project(t, { ...files(['.env', 'docs/a.md', 'README.md']), 'ok.test.js': '' }, {
    mode: 'auto',
    before: (folder) => {
      symlinkSync('.env', join(folder, 'local'));
      saveInGit(folder);
    },
    ask: (options) => asked.push(options) && options.length - 1,
  });
  const risky = ['node --test .env', 'node --test local', 'pytest local::test_a', 'git diff README.md .env', 'git diff docs .', 'git diff --no-index docs .', 'git diff --no-index -- docs .'];
  for (const command of risky) assert.equal(await use('run_command', { command }), `The user did not allow running: ${command}`);
  assert.equal(asked.length, risky.length);
  for (const command of ['node --test ok.test.js', 'git status', 'git diff', 'git diff --stat HEAD', 'git diff -- README.md']) {
    assert.match(await use('run_command', { command }), /^Ran: /, command);
  }
  assert.equal(asked.length, risky.length);
});

test('Auto asks before git prints a secret file that was saved in Git', async (t) => {
  const asked = [];
  const { root, use } = project(t, files(['.env', 'README.md']), {
    mode: 'auto',
    before: saveInGit,
    ask: (options) => asked.push(options) && options.length - 1,
  });
  const ran = async (command) => (await use('run_command', { command })).startsWith('Ran: ');
  const askedAbout = async (commands) => {
    const before = asked.length;
    const answers = [];
    for (const command of commands) if (!(await ran(command))) answers.push(command);
    assert.equal(asked.length - before, answers.length);
    return answers;
  };

  // names, commits and other files' changes are fine
  writeFileSync(join(root, 'README.md'), 'findme=2\n');
  const plain = ['git status', 'git status -sb', 'git status --short README.md', 'git log', 'git log --oneline -5', 'git log -n 3 --stat HEAD', 'git log --name-only -- README.md'];
  assert.deepEqual(await askedAbout([...plain, 'git diff', 'git diff HEAD', 'git diff --stat']), []);

  // what's in the files isn't, once a secret one is among them
  const contents = ['git status -v', 'git status --verb', 'git log -p', 'git log -1 -u', 'git log --patch -- README.md', 'git show', 'git show HEAD'];
  // (options that change how git lists the files, or what it shows of them)
  contents.push('git diff --line-prefix x', 'git diff --stat -p', 'git diff --stat --patch HEAD');
  writeFileSync(join(root, '.env'), 'findme=2\n');
  assert.deepEqual(await askedAbout([...plain, ...contents, 'git diff', 'git diff HEAD', 'git diff -- README.md']), [...contents, 'git diff', 'git diff HEAD']);

  // also when it gets another name
  git(root, 'mv', '.env', 'settings.txt');
  const renamed = ['git diff HEAD', 'git diff --cached', 'git diff --cached -M', 'git diff HEAD -C', 'git diff --find-renames --cached'];
  assert.deepEqual(await askedAbout([...renamed, 'git diff -- README.md', 'git diff --cached --stat']), renamed);
});

test('Auto asks before git prints a private key, whatever its file is called', async (t) => {
  const key = KEYS_INSIDE['old/server.crt'];
  const ask = (options) => options.length - 1;
  const { root, use } = project(t, { 'old/server.crt': key, 'README.md': 'one\n', 'src/pem.js': ABOUT_KEYS, 'src/z.js': '1\n' }, { mode: 'auto', before: saveInGit, ask });
  const ran = async (command) => (await use('run_command', { command })).startsWith('Ran: ');
  git(root, 'tag', 'first');

  // code that only mentions keys is fine
  writeFileSync(join(root, 'src/pem.js'), `// changed\n${ABOUT_KEYS}`);
  writeFileSync(join(root, 'src/z.js'), '2\n');
  assert.equal(await ran('git diff'), true);

  // a change in the middle of the key, where git shows no line that says it's a key
  writeFileSync(join(root, 'old/server.crt'), key.replace(/(?<=\n)MIIE/, 'MIIF'));
  assert.equal(await ran('git diff'), false);
  assert.equal(await ran('git diff -- src/z.js'), true);
  assert.equal(await ran('git diff --stat'), true);
  git(root, 'add', '.');
  assert.equal(await ran('git diff --cached'), false);

  // one that's gone by now: from the last commit, or from an older one
  rmSync(join(root, 'old/server.crt'));
  assert.equal(await ran('git diff HEAD'), false);
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'No key');
  assert.equal(await ran('git diff first'), false);
  assert.equal(await ran('git diff HEAD'), true);
});

test('Auto asks before git shows files outside the folder', async (t) => {
  const ask = (options) => options.length - 1;
  const { root, use } = project(t, { 'app/a.txt': 'one\n', 'other/b.txt': 'one\n' }, { folder: 'app', mode: 'auto', before: saveInGit, ask });
  const ran = async (command) => (await use('run_command', { command })).startsWith('Ran: ');
  writeFileSync(join(root, 'app/a.txt'), 'two\n');
  assert.equal(await ran('git diff'), true);
  writeFileSync(join(root, 'other/b.txt'), 'two\n');
  assert.equal(await ran('git diff'), false);
  assert.equal(await ran('git diff -- a.txt'), true);
});

test('Auto asks before git shows a file or folder that is named by its id', async (t) => {
  const { root, use } = project(t, { '.env': 'KEY=old\n', '.aws/config': 'aws_secret=1\n', 'src/app.js': 'let a = 1;\n' }, { before: saveInGit, mode: 'auto', ask: (options) => options.length - 1 });
  const id = (name) => execFileSync('git', ['rev-parse', name], { cwd: root, encoding: 'utf8' }).trim();
  const ran = async (command) => (await use('run_command', { command })).startsWith('Ran: ');
  const [oldEnv, aws, src] = ['HEAD:.env', 'HEAD:.aws', 'HEAD:src'].map(id);
  writeFileSync(join(root, '.env'), 'KEY=new\n');
  git(root, 'commit', '-qam', 'Second');
  const newEnv = id('HEAD:.env');
  // from here on, no secret file is in Git any more: only the ids lead to the old ones
  git(root, 'rm', '-rq', '--cached', '.env', '.aws');
  git(root, 'commit', '-qm', 'Third');
  git(root, 'tag', '-a', 'v3', '-m', 'Third');
  for (const words of [`${oldEnv}..${newEnv}`, `${src}..${aws}`, aws, `${aws} --cached`, `--cached ${aws}`]) {
    assert.equal(await ran(`git diff ${words}`), false, words);
  }
  writeFileSync(join(root, 'src/app.js'), 'let a = 2;\n');
  git(root, 'commit', '-qam', 'Fourth');
  for (const words of ['v3', 'v3 --cached', 'v3..', `${id('v3')}..HEAD`, 'HEAD...v3', 'src/app.js', 'src', '-- src']) {
    assert.equal(await ran(`git diff ${words}`), true, words);
  }
});

test('Auto asks before git shows a file in the middle of a merge', async (t) => {
  const ask = (options) => options.length - 1;
  const { root, use } = project(t, { 'a.txt': 'one\n' }, { mode: 'auto', before: saveInGit, ask });
  git(root, 'checkout', '-q', '-b', 'theirs');
  writeFileSync(join(root, 'a.txt'), 'theirs\n');
  git(root, 'commit', '-qam', 'Theirs');
  git(root, 'checkout', '-q', '-b', 'mine', 'HEAD^');
  writeFileSync(join(root, 'a.txt'), 'mine\n');
  git(root, 'commit', '-qam', 'Mine');
  assert.throws(() => git(root, 'merge', '-q', 'theirs'));
  assert.equal(await use('run_command', { command: 'git diff' }), 'The user did not allow running: git diff');
});

test('Auto asks when git can’t say what it would show', async (t) => {
  const asked = [];
  const { use } = project(t, files(['README.md']), { mode: 'auto', ask: (options) => asked.push(options) && options.length - 1 });
  assert.equal(await use('run_command', { command: 'git diff' }), 'The user did not allow running: git diff');
  assert.equal(asked.length, 1);
});

test('a private key is off limits under any file name', async (t) => {
  const { use } = project(t, { ...KEYS_INSIDE, 'src/pem.js': ABOUT_KEYS });
  for (const path of Object.keys(KEYS_INSIDE)) {
    assert.match(await use('read_file', { path }), /off limits/, path);
    assert.match(await use('write_file', { path, content: 'x' }), /off limits/, path);
    assert.match(await use('edit_file', { path, old_text: 'BEGIN', new_text: 'x' }), /off limits/, path);
  }
  assert.equal(await use('search', { query: 'MIIEvQIB' }), 'No matches for "MIIEvQIB" in ..');
  assert.match(await use('read_file', { path: 'src/pem.js' }), /That is not a private key/);
});

test('in your home folder, settings, sign-ins and history are off limits too', async (t) => {
  const home = process.env.HOME;
  t.after(() => void (process.env.HOME = home));
  const inHome = ['.config/jarvisai/session.json', '.zsh_history', '.claude.json', 'Library/Cookies/list.txt'];
  const { root, use } = project(t, files([...inHome, 'notes.md', 'shop/.github/ci.yml']), { before: (folder) => void (process.env.HOME = folder) });
  assert.equal(process.env.HOME, root);
  for (const path of inHome) assert.match(await use('read_file', { path }), /off limits/, path);
  assert.match(await use('write_file', { path: '.profile', content: 'x' }), /off limits/);
  assert.match(await use('search', { query: 'findme' }), /^2 matches/);
  assert.match(await use('read_file', { path: 'notes.md' }), /findme=1/);
  assert.match(await use('read_file', { path: 'shop/.github/ci.yml' }), /findme=1/);
});

test('a project’s own hidden files still open, wherever the project is', async (t) => {
  const home = process.env.HOME;
  t.after(() => void (process.env.HOME = home));
  for (const folder of ['shop', '.config/nvim']) {
    const own = ['.eslintrc.json', '.vscode/settings.json', 'Library/list.md'];
    const { use } = project(t, files(own.map((path) => `${folder}/${path}`)), { folder, before: (root) => void (process.env.HOME = root) });
    for (const path of own) assert.match(await use('read_file', { path }), /findme=1/, `${folder}/${path}`);
  }
});
