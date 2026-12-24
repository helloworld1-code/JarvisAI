// The check before JarvisAI for iPhone is packed into an install file (scripts/pack-ios-app.mjs)
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';

import { appProblems, packApp } from '../scripts/pack-ios-app.mjs';

const EXPECTED = { bundleId: 'com.example.app', version: '1.2.3', scheme: 'exampleapp', address: 'https://jarvis.example.com' };
const HERMES = Buffer.from('c61fbc03c103191f', 'hex');
// real iPhone programs are needed, and only Apple's tools can make and read them
const skip = process.platform === 'darwin' && existsSync('/usr/bin/vtool') ? false : 'needs a Mac';

const folder = mkdtempSync(join(tmpdir(), 'ios-package-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const programs = {};
let count = 0;

before(() => {
  if (skip) return;
  const run = (command, ...args) => execFileSync(command, args, { cwd: folder, stdio: 'pipe' });
  writeFileSync(join(folder, 'main.c'), 'int main(void) { return 0; }\n');
  writeFileSync(
    join(folder, 'libSystem.tbd'),
    `--- !tapi-tbd
tbd-version: 4
targets: [ arm64-ios, arm64-ios-simulator ]
install-name: '/usr/lib/libSystem.B.dylib'
exports:
  - targets: [ arm64-ios, arm64-ios-simulator ]
    symbols: [ dyld_stub_binder ]
...
`,
  );
  for (const [name, target, platform] of [['phone', 'arm64-apple-ios16.4', 'ios'], ['simulator', 'arm64-apple-ios16.4-simulator', 'ios-simulator']]) {
    run('clang', '-target', target, '-c', 'main.c', '-o', `${name}.o`);
    run('xcrun', 'ld', '-arch', 'arm64', '-platform_version', platform, '16.4', '26.0', '-o', name, `${name}.o`, '-L.', '-lSystem', '-e', '_main');
    programs[name] = readFileSync(join(folder, name));
  }
});

/** An app as Xcode builds it, small; `change` spoils it as a test wants */
function buildApp(change = () => {}) {
  const app = join(folder, `build-${++count}`, 'Example.app');
  const put = (path, content, mode = 0o644) => {
    mkdirSync(dirname(join(app, path)), { recursive: true });
    writeFileSync(join(app, path), content, { mode });
    chmodSync(join(app, path), mode);
  };
  const plist = (values) => {
    put('Info.plist', JSON.stringify(values));
    execFileSync('plutil', ['-convert', 'binary1', join(app, 'Info.plist')]);
  };
  const info = {
    CFBundleExecutable: 'Example',
    CFBundleIdentifier: 'com.example.app',
    CFBundleShortVersionString: '1.2.3',
    CFBundleVersion: '1',
    CFBundleSupportedPlatforms: ['iPhoneOS'],
    CFBundleURLTypes: [{ CFBundleURLSchemes: ['exampleapp', 'com.example.app'] }],
    MinimumOSVersion: '16.4',
  };
  plist(info);
  put('Example', programs.phone, 0o755);
  put('Frameworks/hermes.framework/hermes', programs.phone, 0o755);
  put('Frameworks/hermes.framework/Info.plist', '');
  symlinkSync('hermes', join(app, 'Frameworks/hermes.framework/current'));
  put('main.jsbundle', Buffer.concat([HERMES, Buffer.from('…https://jarvis.example.com…')]));
  put('assets/assets/fonts/Inter-Regular.ttf', 'font');
  change({ app, put, plist, info });
  return app;
}
const problems = (change) => appProblems(buildApp(change), EXPECTED).join('\n');

test('an app that can run on an iPhone by itself has no problems', { skip }, () => {
  assert.equal(problems(), '');
});

test('it is built for the simulator, or a part of it is', { skip }, () => {
  assert.match(problems(({ put }) => put('Example', programs.simulator, 0o755)), /Example is not built for a real iPhone/);
  assert.match(problems(({ put }) => put('Frameworks/hermes.framework/hermes', programs.simulator, 0o755)), /hermes is not built for a real iPhone/);
});

test('the app’s own code is missing, or would come from a computer', { skip }, () => {
  assert.match(problems(({ app }) => rmSync(join(app, 'main.jsbundle'))), /main\.jsbundle is missing/);
  assert.match(problems(({ put }) => put('main.jsbundle', 'console.log("https://jarvis.example.com")')), /main\.jsbundle is not compiled/);
  assert.match(problems(({ app }) => rmSync(join(app, 'assets'), { recursive: true })), /fonts are missing/);
  assert.match(problems(({ put }) => put('EXDevLauncher.bundle/Info.plist', '')), /development tools/);
});

test('it would look for the server somewhere else', { skip }, () => {
  const code = (text) => problems(({ put }) => put('main.jsbundle', Buffer.concat([HERMES, Buffer.from(text)])));
  assert.match(code('https://other.example.com'), /does not contain https:\/\/jarvis\.example\.com/);
  // the address can also be in the code for another reason, such as a link
  assert.match(code('https://jarvis.example.com/terms http://localhost:4000'), /look for the server on the phone itself/);
});

test('it is another app or version, or sign-in links would not open it', { skip }, () => {
  assert.match(problems(({ plist, info }) => plist({ ...info, CFBundleIdentifier: 'com.other' })), /com\.other instead of com\.example\.app/);
  assert.match(problems(({ plist, info }) => plist({ ...info, CFBundleShortVersionString: '1.0' })), /1\.0 instead of 1\.2\.3/);
  assert.match(problems(({ plist, info }) => plist({ ...info, CFBundleURLTypes: [] })), /exampleapp:\/\/ links/);
});

test('it holds something that must not be in it, or that a free Apple account can’t sign', { skip }, () => {
  assert.match(problems(({ put }) => put('.env', 'SECRET=1')), /\.env/);
  assert.match(problems(({ put }) => put('embedded.mobileprovision', '')), /embedded\.mobileprovision/);
  assert.match(problems(({ put }) => put('PlugIns/Widget.appex/Info.plist', '')), /Widget\.appex/);
});

test('the install file holds the app as it was built, with its links and permissions, and its checksum is right', { skip }, () => {
  const app = buildApp();
  const out = join(folder, 'out');
  const { file, sha256 } = packApp(app, out, 'Example-unsigned');
  assert.equal(file, join(out, 'Example-unsigned.ipa'));
  assert.equal(readFileSync(`${file}.sha256`, 'utf8'), `${sha256}  Example-unsigned.ipa\n`);
  execFileSync('shasum', ['-a', '256', '-c', 'Example-unsigned.ipa.sha256'], { cwd: out, stdio: 'pipe' });

  const opened = join(folder, 'opened');
  execFileSync('unzip', ['-q', file, '-d', opened]);
  const inside = join(opened, 'Payload', 'Example.app');
  execFileSync('diff', ['-r', app, inside]);
  assert.equal(lstatSync(join(inside, 'Example')).mode & 0o777, 0o755);
  assert.ok(lstatSync(join(inside, 'Frameworks/hermes.framework/current')).isSymbolicLink());
});
