// A Jarvis Code task belongs to the folder it was started in: close that folder, or open another one, and the task
// stops there and then. It never reaches the new folder (src/lib/code/task.ts and folder.ts)
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { Disk, openShop, PLACES } from './memory-folder.mjs';

// loaded here, once memory-folder.mjs has set up how the app's own imports are found
const { answerChange, markUndone, ranHere, runCodeTask, undoable, undoChanges } = await import('../src/lib/code/task.ts');

let calls = 0;
const call = (name, args) => ({ id: `call-${++calls}`, name, arguments: JSON.stringify(args) });
const edit = (path, old_text, new_text) => call('edit_file', { path, old_text, new_text });
const write = (path, content) => call('write_file', { path, content });

/** What Jarvis answers at each step, in turn: tool calls, or its last words. Returns how many steps were asked for, and with what */
function jarvisAnswers(...answers) {
  const asked = { steps: 0, messages: [] };
  globalThis.jarvis = async (path, { json: request }) => {
    asked.messages.push(structuredClone(request.messages));
    const answer = await answers[asked.steps++]?.();
    const message = Array.isArray(answer) ? { content: '', tool_calls: answer } : { content: answer ?? 'Done.' };
    return { json: async () => ({ message }) };
  };
  return asked;
}

/** Starts a task in the open folder. `card` gives the change waiting for Allow as soon as there is one */
function start(folder, mode, { chatId = null, earlier = [] } = {}) {
  const stop = new AbortController();
  let show;
  const card = new Promise((resolve) => (show = resolve));
  const task = runCodeTask({
    chatId,
    earlier,
    text: 'Do it',
    folder: folder.openFolder(),
    mode: () => mode,
    signal: stop.signal,
    onUpdate: (work) => {
      const waiting = work.items.find((item) => item.kind === 'change' && item.state === 'asking');
      if (waiting) show(waiting);
    },
  });
  return { task, card, stop };
}
const textOf = (disk, path) => disk.files.get(path)?.toString();
const lastNote = (work) => work.items.findLast((item) => item.kind === 'note')?.text;

for (const place of Object.keys(PLACES)) {
  describe(place, () => {
    test('another folder is opened while Jarvis thinks: its next edit isn’t made there', async () => {
      const { disk: shop, folder } = await openShop(place, { 'README.md': 'Shop\n' });
      let other;
      const asked = jarvisAnswers(async () => {
        other = (await openShop(place, { 'README.md': 'Shop\n' }, 'other')).disk;
        return [edit('README.md', 'Shop', 'Changed')];
      });
      const { work } = await start(folder, 'acceptEdits').task;
      assert.equal(textOf(other, 'README.md'), 'Shop\n');
      assert.equal(textOf(shop, 'README.md'), 'Shop\n');
      assert.equal(work.status, 'stopped');
      assert.match(lastNote(work), /“shop” was closed/);
      assert.equal(asked.steps, 1);
    });

    test('another folder is opened while a change waits for Allow: the change is dropped', async () => {
      const { folder } = await openShop(place, { 'README.md': 'Shop\n' });
      jarvisAnswers(() => [write('notes.txt', 'hello\n')]);
      const { task, card } = start(folder, 'manual');
      const { id } = await card;
      const { disk: other } = await openShop(place, { 'README.md': 'Other\n' }, 'other');
      answerChange(id, true); // too late
      const { work } = await task;
      assert.equal(textOf(other, 'notes.txt'), undefined);
      assert.equal(work.items.find((item) => item.kind === 'change').state, 'skipped');
      assert.equal(work.status, 'stopped');
    });

    test('closing the folder stops the task, and says why', async () => {
      const { disk: shop, folder } = await openShop(place, { 'README.md': 'Shop\n' });
      const asked = jarvisAnswers(() => {
        folder.closeFolder();
        return [edit('README.md', 'Shop', 'Changed')];
      });
      const { work } = await start(folder, 'acceptEdits').task;
      assert.equal(textOf(shop, 'README.md'), 'Shop\n');
      assert.equal(work.status, 'stopped');
      assert.match(lastNote(work), /“shop” was closed/);
      assert.equal(asked.steps, 1);
    });

    test('Stop pressed while Jarvis reads the file it wants to change leaves no card waiting for you', async () => {
      const { disk: shop, folder } = await openShop(place, { 'README.md': 'Shop\n' });
      jarvisAnswers(() => [edit('README.md', 'Shop', 'Changed')]);
      const { task, stop } = start(folder, 'manual');
      shop.meanwhile = async (what) => what === 'read' && stop.abort();
      const { work } = await Promise.race([task, new Promise((_, reject) => setTimeout(reject, 1_000, new Error('still waiting for Allow')))]);
      assert.equal(work.status, 'stopped');
      assert.equal(textOf(shop, 'README.md'), 'Shop\n');
    });

    test('the new folder is still being listed: the old task can’t reach it either', async () => {
      const { folder } = await openShop(place, { 'README.md': 'Shop\n' });
      const other = new Disk({ 'README.md': 'Shop\n' });
      let listed;
      other.meanwhile = () => new Promise((resolve) => (listed = resolve));
      let opening;
      jarvisAnswers(async () => {
        opening = openShop(place, other, 'other');
        while (!listed) await new Promise((resolve) => setTimeout(resolve, 1));
        other.meanwhile = async () => {}; // only the listing is held up
        return [write('notes.txt', 'hello\n')];
      });
      const { work } = await start(folder, 'acceptEdits').task;
      listed();
      await opening;
      assert.equal(textOf(other, 'notes.txt'), undefined);
      assert.equal(work.status, 'stopped');
      assert.match(folder.openFolder().files, /README\.md/);
    });

    test('another folder is opened just as a change is being saved: it isn’t saved there', async () => {
      const { disk: shop, folder } = await openShop(place, { 'README.md': 'Shop\n' });
      const change = await folder.planEdit('README.md', 'Shop', 'Changed');
      const other = new Disk({ 'README.md': 'Shop\n' });
      shop.meanwhile = async (what) => {
        if (what === 'read') await openShop(place, other, 'other');
      };
      const said = await change.apply();
      assert.equal(textOf(other, 'README.md'), 'Shop\n');
      assert.match(said, /README\.md wasn’t changed: its folder was closed/);
    });

    test('a folder found just as another one is opened isn’t mixed up with the new one’s', async () => {
      const { disk: shop, folder } = await openShop(place, { 'src/a.txt': 'old folder\n' });
      const other = new Disk({ 'src/a.txt': 'new folder\n' });
      shop.meanwhile = async (what, path) => {
        shop.meanwhile = async () => {};
        if (what === 'walk' && path === 'src') await openShop(place, other, 'other');
      };
      await folder.readFile('src/a.txt').catch(() => undefined);
      await (await folder.planEdit('src/a.txt', 'new', 'NEW')).apply();
      assert.equal(textOf(other, 'src/a.txt'), 'NEW folder\n');
      assert.equal(textOf(shop, 'src/a.txt'), 'old folder\n');
    });

    test('a folder you open again is the same one, and another one isn’t, whatever its name', async () => {
      const shop = new Disk({ 'README.md': 'Shop\n' });
      const { folder } = await openShop(place, shop);
      const { id } = folder.openFolder();
      await openShop(place, { 'README.md': 'Shop\n' });
      assert.notEqual(folder.openFolder().id, id);
      folder.closeFolder();
      await openShop(place, shop);
      assert.equal(folder.openFolder().id, id);
    });

    test('a plan can be carried out only in the folder it was made in', async () => {
      const shop = new Disk({ 'README.md': 'Shop\n' });
      const { folder } = await openShop(place, shop);
      jarvisAnswers(() => 'The plan: rewrite the README.');
      const { work } = await start(folder, 'plan').task;
      assert.equal(work.plan, true);
      assert.equal(ranHere(work, folder.openFolder()), true);
      await openShop(place, { 'README.md': 'Shop\n' }); // another folder that is called shop too
      assert.equal(ranHere(work, folder.openFolder()), false);
      await openShop(place, shop);
      assert.equal(ranHere(work, folder.openFolder()), true);
      // a chat from your account only has the folder's name
      const saved = structuredClone(work);
      assert.equal(ranHere(saved, folder.openFolder()), true);
      await openShop(place, { 'README.md': 'Shop\n' }, 'other');
      assert.equal(ranHere(saved, folder.openFolder()), false);
    });

    test('in another folder, Jarvis goes on from the chat’s words, not from the files it read in the last one', async () => {
      const shop = new Disk({ 'README.md': 'The first shop\n' });
      const { folder } = await openShop(place, shop);
      const chat = { chatId: `chat in ${place}`, earlier: [{ role: 'user', content: 'Do it' }] };
      jarvisAnswers(() => [call('read_file', { path: 'README.md' })], () => 'Read it.');
      const { work, reply } = await start(folder, 'manual', chat).task;
      const later = { ...chat, earlier: [...chat.earlier, { role: 'assistant', content: reply, work }] };

      const other = jarvisAnswers(() => 'Done.');
      await openShop(place, { 'README.md': 'The other shop\n' });
      await start(folder, 'manual', later).task;
      assert.doesNotMatch(JSON.stringify(other.messages[0]), /The first shop/);
      assert.match(JSON.stringify(other.messages[0]), /Read it\./);
      assert.match(other.messages[0].at(-1).content, /another project folder, “shop”/);
      assert.match(other.messages[0].at(-1).content, /Do it$/);
    });

    test('a task in the same folder goes on where the last one was', async () => {
      const { folder } = await openShop(place, { 'README.md': 'The first shop\n' });
      const chat = { chatId: `one folder in ${place}`, earlier: [] };
      jarvisAnswers(() => [call('read_file', { path: 'README.md' })], () => 'Read it.');
      const { work, reply } = await start(folder, 'manual', chat).task;
      const next = jarvisAnswers(() => 'Done.');
      await start(folder, 'manual', { ...chat, earlier: [{ role: 'user', content: 'Do it' }, { role: 'assistant', content: reply, work }] }).task;
      assert.match(JSON.stringify(next.messages[0]), /The first shop/);
      assert.equal(next.messages[0].at(-1).content, 'Do it');
    });

    test('Undo works only in the folder that was changed', async () => {
      const shop = new Disk({ 'README.md': 'Shop\n' });
      const { folder } = await openShop(place, shop);
      jarvisAnswers(() => [edit('README.md', 'Shop', 'Changed')]);
      const { work } = await start(folder, 'acceptEdits').task;
      const ids = work.items.filter((item) => item.kind === 'change').map((item) => item.id);
      assert.deepEqual(undoable(ids), ids);

      const { disk: other } = await openShop(place, { 'README.md': 'Changed\n' });
      assert.deepEqual(undoable(ids), []);
      assert.deepEqual((await undoChanges(ids)).undone, []);
      assert.equal(textOf(other, 'README.md'), 'Changed\n');

      await openShop(place, shop);
      assert.deepEqual(undoable(ids), ids);
      assert.deepEqual((await undoChanges(ids)).undone, ids);
      assert.equal(textOf(shop, 'README.md'), 'Shop\n');
    });

    test('another folder is opened during an Undo: nothing is undone there', async () => {
      const { disk: shop, folder } = await openShop(place, { 'README.md': 'Shop\n' });
      jarvisAnswers(() => [edit('README.md', 'Shop', 'Changed')]);
      const { work } = await start(folder, 'acceptEdits').task;
      const ids = work.items.filter((item) => item.kind === 'change').map((item) => item.id);
      const other = new Disk({ 'README.md': 'Changed\n' });
      shop.meanwhile = async (what) => {
        if (what === 'read') await openShop(place, other);
      };
      assert.deepEqual((await undoChanges(ids)).undone, []);
      assert.equal(textOf(other, 'README.md'), 'Changed\n');
      assert.equal(textOf(shop, 'README.md'), 'Changed\n');
    });
  });
}

test('Undo marks its changes in the chat as it is by now, and touches nothing else', () => {
  const change = (id) => ({ id, kind: 'change', path: 'a.txt', title: 'Change a.txt', lines: [], added: 1, removed: 0, created: false, state: 'auto' });
  const work = { folder: 'shop', mode: 'auto', status: 'done', items: [change('one'), change('two')] };
  const chat = [{ role: 'user', content: 'Do it' }, { role: 'assistant', content: 'Done.', work }, { role: 'user', content: 'sent while Undo was working' }];
  const marked = markUndone(chat, ['two']);
  assert.deepEqual(marked[1].work.items.map((item) => item.state), ['auto', 'undone']);
  assert.equal(marked[0], chat[0]);
  assert.equal(marked[2], chat[2]);
  assert.equal(work.items[1].state, 'auto'); // the chat you had stays as it was
  assert.equal(markUndone(chat, ['a change in another chat']), chat);
});
