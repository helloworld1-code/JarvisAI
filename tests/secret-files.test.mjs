// Jarvis Code never opens secret files, on the website and in the Mac and Windows app (src/lib/code/folder.ts), and the
// app's own second list (desktop/src-tauri/capabilities/main-folder.json) blocks the same ones
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { ABOUT_KEYS, KEYS_INSIDE, ORDINARY, OTHER_SPELLINGS, SECRET } from '../cli/test/secret-examples.js';
import { fileIn, openShop, PLACES } from './memory-folder.mjs';

const files = (paths) => Object.fromEntries(paths.map((path) => [path, 'findme=1\n']));
const refused = (attempt) => attempt.then(() => false, (error) => /off limits/.test(error.message));

for (const place of Object.keys(PLACES)) {
  describe(place, () => {
    test('secret files are refused, whatever Jarvis wants to do with them', async () => {
      const { folder } = await openShop(place, files(SECRET));
      const opened = [];
      for (const path of SECRET) {
        const answers = await Promise.all([
          refused(folder.readFile(path)),
          refused(folder.planEdit(path, 'findme=1', 'findme=2')),
          refused(folder.planWrite(path, 'x')),
          refused(folder.openTextFile(fileIn(folder, path))),
        ]);
        if (answers.includes(false)) opened.push(path);
      }
      assert.deepEqual(opened, []);
    });

    test('a search never shows what is in them, and the file panel marks them', async () => {
      const { folder } = await openShop(place, { ...files(SECRET), 'src/app.ts': 'findme=1\n' });
      assert.equal(await folder.searchProject('findme'), '1 matches for "findme":\nsrc/app.ts:1: findme=1');
      assert.doesNotMatch(await folder.listFolder('.'), /\.(ssh|aws|git|envs)\//);
      const entries = await folder.folderEntries('.');
      assert.deepEqual(entries.filter((entry) => !entry.secret).map((entry) => entry.name).sort(), ['.azure', '.cargo', '.config', '.docker', '.kube', '.streamlit', 'android', 'apps', 'config', 'deploy', 'k8s', 'secrets', 'src']);
    });

    test('ordinary files with similar names still open', async () => {
      const { folder } = await openShop(place, files(ORDINARY));
      for (const path of ORDINARY) assert.match(await folder.readFile(path), /findme=1/, path);
      assert.equal(await folder.listFolder('src/credentials'), 'src/credentials:\nindex.ts');
      assert.match(await folder.searchProject('findme', 'src/credentials'), /^1 matches/);
      assert.deepEqual(await folder.folderEntries('src/credentials'), [
        { name: 'index.ts', path: 'src/credentials/index.ts', folder: false, secret: false },
      ]);
      // (a search shows 40 matches at most)
      for (const some of [ORDINARY.slice(0, 30), ORDINARY.slice(30)]) {
        const { folder: part } = await openShop(place, files(some));
        assert.match(await part.searchProject('findme'), new RegExp(`^${some.length} match`));
      }
    });

    test('you can make a folder called credentials, but not a secret file or a folder of secrets', async () => {
      const { disk, folder } = await openShop(place, { 'README.md': 'Shop\n' });
      for (const [path, kind] of [['src/credentials', 'file'], ['.env', 'file'], ['.ssh', 'folder'], ['src/.aws', 'folder']]) {
        assert.equal(await refused(folder.createEntry(path, kind)), true, `${kind} ${path}`);
      }
      assert.equal(await folder.createEntry('src/credentials', 'folder'), 'src/credentials');
      assert.equal(disk.kind('src/credentials'), 'directory');
    });

    test('another spelling or a folder of secrets doesn’t get around it', async () => {
      const { folder } = await openShop(place, files(['.env', 'config/.env', '.ssh/known_hosts']));
      for (const path of OTHER_SPELLINGS) assert.equal(await refused(folder.readFile(path)), true, path);
      const { folder: aws } = await openShop(place, files(['config']), '.aws');
      assert.equal(await refused(aws.readFile('config')), true);
    });

    test('a private key is off limits under any file name', async () => {
      const { folder } = await openShop(place, { ...KEYS_INSIDE, 'src/pem.js': ABOUT_KEYS });
      for (const path of Object.keys(KEYS_INSIDE)) {
        assert.equal(await refused(folder.readFile(path)), true, path);
        assert.equal(await refused(folder.planEdit(path, 'BEGIN', 'x')), true, path);
        assert.equal(await refused(folder.planWrite(path, 'x')), true, path);
      }
      assert.equal(await folder.searchProject('MIIEvQIB'), 'No matches for "MIIEvQIB" in ..');
      assert.match(await folder.readFile('src/pem.js'), /That is not a private key/);
    });
  });
}

test('the Mac and Windows app blocks the same files itself', () => {
  const { permissions } = JSON.parse(readFileSync(new URL('../desktop/src-tauri/capabilities/main-folder.json', import.meta.url), 'utf8'));
  const deny = permissions.find((permission) => permission.identifier === 'fs:scope').deny.map(({ path }) => path);
  // "**/" is any folder (or none) and "*" any part of a name
  const pattern = (glob) => new RegExp(`^${glob.split('**/').map((part) => part.split('**').map((text) => text.split('*').map((name) => name.replace(/[.\\+?^${}()|[\]]/g, '\\$&')).join('[^/]*')).join('.*')).join('(?:.*/)?')}$`);
  const denied = (path) => deny.filter((glob) => !glob.startsWith('$')).some((glob) => pattern(glob).test(`/work/shop/${path}`));
  // the app compares letter case, so ".ENV.local" stays with the shared list
  assert.deepEqual(SECRET.filter((path) => path !== '.ENV.local' && !denied(path)), []);
  assert.deepEqual(ORDINARY.filter(denied), []);
});
