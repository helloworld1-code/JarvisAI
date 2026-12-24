// Packs JarvisAI for iPhone, as Xcode built it, into an install file (.ipa) without a signature. It checks the app
// first: a build for the simulator, or one that needs a computer to run, would install and then not start.
//
//   node scripts/pack-ios-app.mjs path/to/JarvisAI.app folder-for-the-ipa
//
// It needs a Mac (Apple's tools read the programs) and EXPO_PUBLIC_API_URL, the server address the app was built
// with. Used by .github/workflows/ios-personal.yml; how to sign and install the file is in docs/ios-install.md.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const run = (command, args, options) => execFileSync(command, args, { encoding: 'utf8', ...options });

/** Every file in the app, as paths inside it; links are left alone */
const filesIn = (app) =>
  readdirSync(app, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(app, join(entry.parentPath, entry.name)));

function isProgram(path) {
  const start = Buffer.alloc(4);
  const file = openSync(path, 'r');
  readSync(file, start, 0, 4, 0);
  closeSync(file);
  return ['cffaedfe', 'cafebabe', 'cafebabf'].includes(start.toString('hex'));
}

/** The programs in the app: its own and those in its frameworks */
const programsIn = (app) => filesIn(app).filter((path) => isProgram(join(app, path)));

const infoOf = (app) => JSON.parse(run('plutil', ['-convert', 'json', '-o', '-', join(app, 'Info.plist')]));

/** What would keep this app from running on an iPhone by itself, in plain words; empty when nothing does */
export function appProblems(app, { bundleId, version, scheme, address }) {
  const problems = [];
  const files = filesIn(app);

  const info = infoOf(app);
  if (info.CFBundleIdentifier !== bundleId) problems.push(`The app is ${info.CFBundleIdentifier} instead of ${bundleId}.`);
  if (info.CFBundleShortVersionString !== version) problems.push(`The version is ${info.CFBundleShortVersionString} instead of ${version}.`);
  if (!info.CFBundleURLTypes?.some((type) => type.CFBundleURLSchemes?.includes(scheme))) {
    problems.push(`The app does not open ${scheme}:// links, which bring you back after signing in with Google or GitHub.`);
  }

  for (const program of programsIn(app)) {
    const path = join(app, program);
    const platforms = [...run('vtool', ['-show-build', path]).matchAll(/^\s*platform (\S+)/gm)].map((match) => match[1]);
    const forPhones = platforms.length > 0 && platforms.every((platform) => platform === 'IOS');
    if (!forPhones || !run('lipo', ['-archs', path]).split(/\s+/).includes('arm64')) {
      problems.push(`${program} is not built for a real iPhone (${platforms.join(', ') || 'unknown'}).`);
    }
  }

  if (!files.includes('main.jsbundle')) problems.push('main.jsbundle is missing: the app would need a computer to load its code from.');
  else {
    const code = readFileSync(join(app, 'main.jsbundle'));
    // how a file compiled by Hermes, the app's JavaScript engine, begins
    if (code.subarray(0, 8).toString('hex') !== 'c61fbc03c103191f') problems.push('main.jsbundle is not compiled, so this is not a release build.');
    if (!code.includes(address)) problems.push(`main.jsbundle does not contain ${address}, so the app would look for the server somewhere else.`);
    // what src/lib/api-url.ts falls back to when the build didn't get EXPO_PUBLIC_API_URL
    if (code.includes('http://localhost:4000')) problems.push('main.jsbundle contains http://localhost:4000: the app would look for the server on the phone itself.');
  }
  if (!files.some((path) => /^assets\/.*\.(ttf|otf)$/.test(path))) problems.push('The app’s fonts are missing from its assets folder.');
  if (files.some((path) => /EXDev(Launcher|Menu)/.test(path))) problems.push('The app contains Expo’s development tools, so this is not a release build.');

  for (const path of files.filter((path) => /(^|\/)\.env|\.(mobileprovision|p8|p12|pem|key)$/.test(path))) {
    problems.push(`${path} must not be in the app: everyone with the file can read it.`);
  }
  for (const part of new Set(files.map((path) => path.match(/[^/]+\.appex(?=\/)/)?.[0]).filter(Boolean))) {
    problems.push(`${part} is an extension. A free Apple account has to sign each one as another app.`);
  }
  return problems;
}

/** Writes folder/name.ipa and its checksum (name.ipa.sha256) */
export function packApp(app, folder, name) {
  const file = join(resolve(folder), `${name}.ipa`);
  mkdirSync(folder, { recursive: true });
  rmSync(file, { force: true });
  const work = mkdtempSync(join(tmpdir(), 'ipa-'));
  try {
    // an .ipa is a ZIP with the app in a folder called Payload; -y keeps links as links
    mkdirSync(join(work, 'Payload'));
    run('cp', ['-RPp', resolve(app), join(work, 'Payload', basename(app))]);
    run('zip', ['-qryX', file, 'Payload'], { cwd: work });
    run('unzip', ['-tqq', file]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
  writeFileSync(`${file}.sha256`, `${sha256}  ${basename(file)}\n`);
  return { file, sha256 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [app, folder] = process.argv.slice(2);
  const address = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!app || !folder || !address) {
    console.error('Use: EXPO_PUBLIC_API_URL=https://… node scripts/pack-ios-app.mjs path/to/JarvisAI.app folder-for-the-ipa');
    process.exit(1);
  }
  const { expo } = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  const problems = appProblems(app, { bundleId: expo.ios.bundleIdentifier, version: expo.version, scheme: expo.scheme, address });
  for (const problem of problems) console.error(`${process.env.GITHUB_ACTIONS ? '::error::' : ''}${problem}`);
  if (problems.length) process.exit(1);

  const { file, sha256 } = packApp(app, folder, `${basename(app, '.app')}-unsigned`);
  const info = infoOf(app);
  const megabytes = (path) => `${(statSync(path).size / 1e6).toFixed(1)} MB`;
  console.log(`- ${basename(file)}, ${megabytes(file)}, not signed yet`);
  console.log(`- ${info.CFBundleIdentifier}, version ${info.CFBundleShortVersionString} (${info.CFBundleVersion}), for iOS ${info.MinimumOSVersion} or later`);
  console.log(`- ${programsIn(app).length} programs, all for a real iPhone (arm64)`);
  console.log(`- its own code (${megabytes(join(app, 'main.jsbundle'))}) and fonts are inside; it uses ${address}`);
  console.log(`- SHA-256 ${sha256}`);
}
