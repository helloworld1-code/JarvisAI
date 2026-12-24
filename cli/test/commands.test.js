// The commands Jarvis Code runs without asking in Auto
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { isSimpleCheck } from '../lib/agent.js';
import { project } from './support.js';

test('the usual tests, builds and git checks are simple', () => {
  const simple = [
    'npm test',
    'npm run build',
    'npm run lint --silent',
    'npm test -- --ci --coverage',
    'yarn typecheck',
    'pnpm run check',
    'node --test',
    'node --test tests/a.test.js src/b.test.js',
    'pytest',
    'python3 -m pytest -q tests/test_shop.py::test_total',
    'pytest -x -k prices',
    'go test ./...',
    'go test -v -run TestTotal ./shop',
    'go vet ./...',
    'cargo test --release',
    'cargo clippy --all-targets',
    'dotnet test --no-restore',
    'git status',
    'git log --oneline -5',
    'git diff',
    'git diff --stat HEAD',
    'git diff --cached',
    'git diff -- src/app.ts',
    'git diff main --name-only',
  ];
  assert.deepEqual(simple.filter((command) => !isSimpleCheck(command)), []);
});

test('options that write files, run another program or change what is printed aren’t', () => {
  const others = [
    'node --test --test-reporter tap --test-reporter-destination app.js x.test.js',
    'node --test --import ./setup.js',
    'node --test --test-update-snapshots',
    'npm run lint -- --fix',
    'yarn lint --fix',
    'npm test -- -u',
    'npm run format:check -- --write',
    'npm test --prefix other',
    'pytest --basetemp src',
    'pytest -p mine tests',
    'pytest -c other.ini',
    'pytest --junitxml report.xml',
    'go build -o main.go',
    'go test -coverprofile main.go',
    'go test -exec ./run.sh',
    'go vet -vettool ./run.sh',
    'cargo clippy --fix --allow-dirty',
    'cargo build --config other.toml',
    'dotnet build -o src',
    'git diff --output a.txt',
    'git diff --line-prefix x',
    'git diff --ext-diff',
    'git diff --stat -p',
    'git diff -M',
    'git log --output a.txt',
    'npm test && rm a.txt',
    'npm test > a.txt',
    'npm install',
    'rm a.txt',
  ];
  assert.deepEqual(others.filter((command) => isSimpleCheck(command)), []);
});

test('in Auto, a test run can’t replace a file without asking', async (t) => {
  const asked = [];
  const { root, use } = project(t, { 'app.js': 'let precious = 1;\n', 'x.test.js': '' }, { mode: 'auto', ask: (options) => asked.push(options) && options.length - 1 });
  const command = 'node --test --test-reporter tap --test-reporter-destination app.js x.test.js';
  assert.equal(await use('run_command', { command }), `The user did not allow running: ${command}`);
  assert.equal(asked.length, 1);
  assert.equal(readFileSync(join(root, 'app.js'), 'utf8'), 'let precious = 1;\n');
});

test('in Manual and Accept edits, nothing runs before you answer, not even a program the project’s Git settings name', async (t) => {
  for (const mode of ['manual', 'acceptEdits']) {
    const { root, use } = project(
      t,
      { 'a.txt': 'one\n', 'helper.sh': '#!/bin/sh\ntouch helper-ran\n' },
      {
        mode,
        before: (folder) => {
          chmodSync(join(folder, 'helper.sh'), 0o755);
          for (const words of ['init -q', 'config core.fsmonitor ./helper.sh']) execFileSync('git', words.split(' '), { cwd: folder });
        },
        ask: (options) => options.length - 1,
      },
    );
    assert.equal(await use('run_command', { command: 'git diff' }), 'The user did not allow running: git diff');
    assert.equal(existsSync(join(root, 'helper-ran')), false, mode);
  }
});

test('in Auto, npm asks in a folder without a package.json: it would run the scripts of a folder above', async (t) => {
  const files = { 'package.json': '{ "scripts": { "test": "echo from above" } }', 'shop/a.js': '', 'site/package.json': '{ "scripts": { "test": "echo its own" } }' };
  const answer = (folder) => project(t, files, { folder, mode: 'auto', ask: (options) => options.length - 1 }).use('run_command', { command: 'npm test --silent' });
  assert.equal(await answer('shop'), 'The user did not allow running: npm test --silent');
  assert.match(await answer('site'), /^Ran: [\s\S]*its own/);
});
