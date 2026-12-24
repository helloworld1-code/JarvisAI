// Jarvis Code in the terminal changes your files without damaging them
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { project } from './support.js';

const MARK = '\uFEFF'; // a byte-order mark: Excel needs it at the start of a UTF-8 CSV to show accents
const windows1252 = Buffer.from('nombre,ciudad\nJosé,León\nprecio=10\n', 'latin1'); // one byte per accented letter

test('a file that isn’t UTF-8 is left alone, and the reason is given', async (t) => {
  const { root, use } = project(t, { 'clientes.csv': windows1252 });
  assert.match(await use('edit_file', { path: 'clientes.csv', old_text: 'precio=10', new_text: 'precio=12' }), /clientes\.csv isn’t saved as UTF-8/);
  assert.match(await use('write_file', { path: 'clientes.csv', content: 'nombre\n' }), /clientes\.csv isn’t saved as UTF-8/);
  assert.deepEqual(readFileSync(join(root, 'clientes.csv')), windows1252);
  assert.match(await use('read_file', { path: 'clientes.csv' }), /precio=10/);
});

test('a file with letters that are already broken can be repaired', async (t) => {
  const { root, use } = project(t, { 'clientes.csv': 'Jos\uFFFD,Le\uFFFDn\n' });
  assert.equal(await use('edit_file', { path: 'clientes.csv', old_text: 'Jos\uFFFD,Le\uFFFDn', new_text: 'José,León' }), 'Changed clientes.csv.');
  assert.equal(readFileSync(join(root, 'clientes.csv'), 'utf8'), 'José,León\n');
});

test('a picture or a program isn’t replaced with text', async (t) => {
  const picture = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
  const program = Buffer.from('\0asm\u0001\0\0\0');
  const { root, use } = project(t, { 'logo.png': picture, 'app.wasm': program });
  assert.match(await use('write_file', { path: 'logo.png', content: '<svg/>' }), /logo\.png isn’t/);
  assert.match(await use('write_file', { path: 'app.wasm', content: 'x' }), /app\.wasm isn’t/);
  assert.deepEqual(readFileSync(join(root, 'logo.png')), picture);
  assert.deepEqual(readFileSync(join(root, 'app.wasm')), program);
});

test('a byte-order mark and Windows line endings survive an edit', async (t) => {
  const { root, use } = project(t, { 'ventas.csv': `${MARK}nombre\r\nJosé 🙂\r\nprecio=10\r\n` });
  assert.equal(await use('edit_file', { path: 'ventas.csv', old_text: 'José 🙂\nprecio=10', new_text: 'José 🙂\nprecio=12' }), 'Changed ventas.csv.');
  assert.deepEqual(readFileSync(join(root, 'ventas.csv')), Buffer.from(`${MARK}nombre\r\nJosé 🙂\r\nprecio=12\r\n`));
});

test('a byte-order mark survives rewriting the whole file', async (t) => {
  const { root, use } = project(t, { 'ventas.csv': `${MARK}nombre\nJosé\n` });
  assert.equal(await use('write_file', { path: 'ventas.csv', content: 'nombre\nAna\n' }), 'Replaced ventas.csv.');
  assert.deepEqual(readFileSync(join(root, 'ventas.csv')), Buffer.from(`${MARK}nombre\nAna\n`));
});

test('a file you saved while Jarvis waited for your answer isn’t overwritten', async (t) => {
  const { root, use } = project(t, { 'notes.md': 'one\n', 'plan.md': 'one\n' }, {
    mode: 'manual',
    ask: () => {
      for (const name of ['notes.md', 'plan.md', 'new.md']) writeFileSync(join(root, name), 'mine\n');
      return 0;
    },
  });
  assert.match(await use('edit_file', { path: 'notes.md', old_text: 'one', new_text: 'two' }), /changed while waiting/);
  writeFileSync(join(root, 'plan.md'), 'one\n');
  assert.match(await use('write_file', { path: 'plan.md', content: 'two\n' }), /changed while waiting/);
  writeFileSync(join(root, 'plan.md'), 'mine\n');
  assert.equal(readFileSync(join(root, 'plan.md'), 'utf8'), 'mine\n');
});

test('new and missing files work as before', async (t) => {
  const { root, use } = project(t, { 'notes.md': 'one\n' });
  assert.equal(await use('write_file', { path: 'docs/año.md', content: 'Año 2026 🎉\n' }), 'Created docs/año.md.');
  assert.equal(readFileSync(join(root, 'docs/año.md'), 'utf8'), 'Año 2026 🎉\n');
  assert.match(await use('edit_file', { path: 'nothing.md', old_text: 'a', new_text: 'b' }), /There is no file at nothing\.md/);
  assert.match(await use('edit_file', { path: 'docs', old_text: 'a', new_text: 'b' }), /There is no file at docs/);
});
