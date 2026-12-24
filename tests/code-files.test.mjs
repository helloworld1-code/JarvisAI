// Jarvis Code changes your files without damaging them: the website and the Mac and Windows app (src/lib/code/folder.ts)
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Disk, fileIn, openShop, PLACES } from './memory-folder.mjs';

const MARK = '\uFEFF'; // a byte-order mark: Excel needs it at the start of a UTF-8 CSV to show accents
const windows1252 = Buffer.from('nombre,ciudad\nJosé,León\nprecio=10\n', 'latin1'); // one byte per accented letter

for (const place of Object.keys(PLACES)) {
  describe(place, () => {
    test('a file that isn’t UTF-8 is left alone, and the reason is given', async () => {
      const { disk, folder } = await openShop(place, { 'clientes.csv': windows1252 });
      await assert.rejects(folder.planEdit('clientes.csv', 'precio=10', 'precio=12'), /clientes\.csv isn’t saved as UTF-8/);
      await assert.rejects(folder.planWrite('clientes.csv', 'nombre\n'), /clientes\.csv isn’t saved as UTF-8/);
      await assert.rejects(folder.openTextFile(fileIn(folder, 'clientes.csv')), /clientes\.csv isn’t saved as UTF-8/);
      assert.deepEqual(disk.files.get('clientes.csv'), windows1252);
    });

    // the app gives a file's text and size, not its bytes, and half an emoji is as long as the "\uFFFD" read in its place
    test('nor is a file with half an emoji in it', { skip: place !== 'Chrome and Edge' }, async () => {
      const cutOff = Buffer.concat([Buffer.from('id,note\n1,'), Buffer.from('🙂').subarray(0, 3), Buffer.from('\nprecio=10\n')]);
      const { disk, folder } = await openShop(place, { 'export.csv': cutOff });
      await assert.rejects(folder.planEdit('export.csv', 'precio=10', 'precio=12'), /export\.csv isn’t saved as UTF-8/);
      assert.deepEqual(disk.files.get('export.csv'), cutOff);
    });

    test('Jarvis can still read a file that isn’t UTF-8', async () => {
      const { folder } = await openShop(place, { 'clientes.csv': windows1252 });
      assert.match(await folder.readFile('clientes.csv'), /precio=10/);
    });

    test('a file with letters that are already broken can be repaired', async () => {
      const { disk, folder } = await openShop(place, { 'clientes.csv': `${MARK}Jos\uFFFD,Le\uFFFDn\n` });
      await (await folder.planEdit('clientes.csv', 'Jos\uFFFD,Le\uFFFDn', 'José,León')).apply();
      assert.deepEqual(disk.files.get('clientes.csv'), Buffer.from(`${MARK}José,León\n`));
    });

    test('a picture or a program isn’t replaced with text', async () => {
      const picture = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
      const { folder } = await openShop(place, { 'logo.png': picture, 'app.wasm': '\0asm\u0001\0\0\0' });
      await assert.rejects(folder.planWrite('logo.png', '<svg/>'), /logo\.png isn’t/);
      await assert.rejects(folder.planWrite('app.wasm', 'x'), /app\.wasm isn’t/);
    });

    test('a byte-order mark survives an edit, and Undo gives back the same bytes', async () => {
      const original = Buffer.from(`${MARK}nombre\r\nJosé 🙂\r\nprecio=10\r\n`);
      const { disk, folder } = await openShop(place, { 'ventas.csv': original });
      const change = await folder.planEdit('ventas.csv', 'José 🙂\nprecio=10', 'José 🙂\nprecio=12');
      assert.equal(await change.apply(), 'Changed ventas.csv.');
      assert.deepEqual(disk.files.get('ventas.csv'), Buffer.from(`${MARK}nombre\r\nJosé 🙂\r\nprecio=12\r\n`));
      assert.equal(await folder.revertChange('ventas.csv', change.exact.after, change.exact.before), 'reverted');
      assert.deepEqual(disk.files.get('ventas.csv'), original);
    });

    test('a byte-order mark survives rewriting the whole file, and isn’t shown as a change', async () => {
      const { disk, folder } = await openShop(place, { 'ventas.csv': `${MARK}nombre\nJosé\n` });
      const change = await folder.planWrite('ventas.csv', 'nombre\nAna\n');
      assert.deepEqual(folder.diffLines(change.before, change.after).lines, [
        { kind: 'same', text: 'nombre' },
        { kind: 'removed', text: 'José' },
        { kind: 'added', text: 'Ana' },
      ]);
      assert.equal(await change.apply(), 'Replaced ventas.csv.');
      assert.deepEqual(disk.files.get('ventas.csv'), Buffer.from(`${MARK}nombre\nAna\n`));
      assert.equal(await folder.revertChange('ventas.csv', change.exact.after, change.exact.before), 'reverted');
      assert.deepEqual(disk.files.get('ventas.csv'), Buffer.from(`${MARK}nombre\nJosé\n`));
    });

    test('a byte-order mark survives your own save in the file panel', async () => {
      const { disk, folder } = await openShop(place, { 'ventas.csv': `${MARK}nombre\nJosé\n` });
      const opened = await folder.openTextFile(fileIn(folder, 'ventas.csv'));
      assert.equal(opened, 'nombre\nJosé\n');
      assert.equal(await folder.saveTextFile(fileIn(folder, 'ventas.csv'), opened, 'nombre\nAna\n'), 'saved');
      assert.deepEqual(disk.files.get('ventas.csv'), Buffer.from(`${MARK}nombre\nAna\n`));
    });

    test('a file that changed meanwhile isn’t overwritten', async () => {
      const { disk, folder } = await openShop(place, { 'notes.md': 'one\n' });
      const change = await folder.planEdit('notes.md', 'one', 'two');
      const opened = await folder.openTextFile(fileIn(folder, 'notes.md'));
      disk.files.set('notes.md', windows1252);
      assert.match(await change.apply(), /changed while waiting/);
      assert.equal(await folder.saveTextFile(fileIn(folder, 'notes.md'), opened, 'mine\n'), 'changed');
      assert.equal(await folder.revertChange('notes.md', 'two\n', 'one\n'), 'changed');
      assert.deepEqual(disk.files.get('notes.md'), windows1252);
    });

    test('the editor never opens or saves a file of another folder, even the same file there', async () => {
      const { disk: shop, folder } = await openShop(place, { '.gitignore': 'node_modules\n' });
      const file = fileIn(folder, '.gitignore');
      const opened = await folder.openTextFile(file);
      const { disk: other } = await openShop(place, { '.gitignore': 'node_modules\n' });
      await assert.rejects(folder.saveTextFile(file, opened, 'node_modules\ndist\n'), /\.gitignore wasn’t changed: its folder was closed/);
      await assert.rejects(folder.openTextFile(file), /its folder was closed/);
      assert.equal(shop.files.get('.gitignore').toString(), 'node_modules\n');
      assert.equal(other.files.get('.gitignore').toString(), 'node_modules\n');
      assert.deepEqual(folder.yourSaves(), []);
      await openShop(place, shop); // the first folder again: now it can be saved
      assert.equal(await folder.saveTextFile(file, opened, 'node_modules\ndist\n'), 'saved');
    });

    test('nor when the other folder is opened just as you save', async () => {
      const { disk: shop, folder } = await openShop(place, { 'notes.md': 'shop\n' });
      const opened = await folder.openTextFile(fileIn(folder, 'notes.md'));
      const other = new Disk({ 'notes.md': 'other\n' });
      shop.meanwhile = async (what) => {
        if (what === 'read') await openShop(place, other);
      };
      await assert.rejects(folder.saveTextFile(fileIn(folder, 'notes.md'), opened, 'mine\n'), /its folder was closed/);
      assert.equal(shop.files.get('notes.md').toString(), 'shop\n');
      assert.equal(other.files.get('notes.md').toString(), 'other\n');
    });

    test('nor does a new file or folder', async () => {
      for (const kind of ['file', 'folder']) {
        const { disk: shop, folder } = await openShop(place, { 'docs/a.md': '' });
        const other = new Disk({ 'docs/a.md': '' });
        shop.meanwhile = async () => void (await openShop(place, other));
        await assert.rejects(folder.createEntry('docs/new', kind), /its folder was closed/);
        assert.deepEqual([shop.kind('docs/new'), other.kind('docs/new')], [null, null]);
      }
    });

    test('a save that ends after another folder was opened isn’t listed as a change there', async () => {
      const { disk: shop, folder } = await openShop(place, { 'notes.md': 'shop\n' });
      const other = new Disk({ 'notes.md': 'other\n' });
      const opened = await folder.openTextFile(fileIn(folder, 'notes.md'));
      shop.meanwhile = async (what) => {
        if (what === 'write') await openShop(place, other);
      };
      assert.equal(await folder.saveTextFile(fileIn(folder, 'notes.md'), opened, 'mine\n'), 'saved');
      assert.deepEqual([shop.files.get('notes.md').toString(), other.files.get('notes.md').toString()], ['mine\n', 'other\n']);
      assert.deepEqual([folder.yourSaves(), folder.takeFolderNotices()], [[], []]);

      const { disk: again } = await openShop(place, { 'notes.md': 'shop\n' });
      again.meanwhile = shop.meanwhile;
      assert.equal(await folder.createEntry('new.md', 'file'), 'new.md');
      assert.deepEqual([again.kind('new.md'), other.kind('new.md')], ['file', null]);
      assert.deepEqual([folder.yourSaves(), folder.takeFolderNotices()], [[], []]);
    });

    test('a new file is written as given', async () => {
      const { disk, folder } = await openShop(place, { 'notes.md': 'one\n' });
      assert.equal(await (await folder.planWrite('docs/año.md', 'Año 2026 🎉\n')).apply(), 'Created docs/año.md.');
      assert.deepEqual(disk.files.get('docs/año.md'), Buffer.from('Año 2026 🎉\n'));
    });
  });
}
