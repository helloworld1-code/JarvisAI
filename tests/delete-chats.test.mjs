// Deleted chats stay deleted, whatever was still on its way, and nothing else is deleted with them (src/lib/chat-history.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { createDeletions, deleteAllHistory, onHistoryCleared, pushConversation, readLocalHistory, writeLocalHistory } = await import('../src/lib/chat-history.ts');

const later = () => Date.now() + 1;
const chat = { id: 'c1', title: 'Trip', messages: [{ role: 'user', content: 'hi' }], createdAt: '2026-12-23', updatedAt: '2026-12-23', synced: false };

test('replies still being written stop before the account is asked to delete the chats', async () => {
  const order = [];
  globalThis.jarvis = async (path, { method }) => void order.push(`${method} ${path}`);
  const stop = onHistoryCleared({ starting: () => void order.push('replies stop'), done: () => order.push('lists empty') });
  await writeLocalHistory('me', [chat]);
  await deleteAllHistory('me');
  assert.deepEqual(order, ['replies stop', 'DELETE /api/conversations', 'lists empty']);
  assert.deepEqual(await readLocalHistory('me'), []);
  stop();
  await deleteAllHistory('me');
  assert.equal(order.length, 4); // the second time only the account hears about it
});

test('a chat that is just being saved is deleted too', async () => {
  const order = [];
  let saved;
  globalThis.jarvis = async (path, { method }) => {
    if (method === 'PUT') await new Promise((resolve) => (saved = resolve));
    order.push(method);
  };
  const saving = pushConversation(chat, 'me');
  const deleting = deleteAllHistory('me');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(order, []);
  saved();
  await Promise.all([saving, deleting]);
  assert.deepEqual(order, ['PUT', 'DELETE']);
});

test('a chat that couldn’t be saved doesn’t keep the others from being deleted', async () => {
  const order = [];
  globalThis.jarvis = async (path, { method }) => {
    order.push(method);
    if (method === 'PUT') throw new Error('offline');
  };
  const saving = assert.rejects(pushConversation(chat, 'me'), /offline/);
  await deleteAllHistory('me');
  await saving;
  assert.deepEqual(order, ['PUT', 'DELETE']);
});

test('a chat saved while all chats are being deleted doesn’t come back, such as one whose research ends just then', async () => {
  const order = [];
  let answer;
  globalThis.jarvis = async (path, { method }) => {
    order.push(method);
    if (method === 'DELETE') await new Promise((resolve, reject) => (answer = { resolve, reject }));
  };
  const deleting = deleteAllHistory('me');
  await new Promise((resolve) => setTimeout(resolve, 20));
  const late = assert.rejects(pushConversation(chat, 'me'), /being deleted/);
  answer.resolve();
  await Promise.all([deleting, late]);
  assert.deepEqual(order, ['DELETE']);

  // when that's over, chats are saved again: also if they couldn't be deleted
  const failing = assert.rejects(deleteAllHistory('me'), /offline/);
  await new Promise((resolve) => setTimeout(resolve, 20));
  answer.reject(new Error('offline'));
  await failing;
  await pushConversation(chat, 'me');
  assert.deepEqual(order, ['DELETE', 'DELETE', 'PUT']);
});

test('a save that hangs on a lost connection doesn’t hold up deleting for good', { timeout: 5_000 }, async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const order = [];
  globalThis.jarvis = (path, { method, signal }) => {
    order.push(method);
    return method === 'PUT' ? new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('stopped')))) : Promise.resolve();
  };
  const saving = assert.rejects(pushConversation(chat, 'me'), /stopped/);
  const deleting = deleteAllHistory('me');
  context.mock.timers.tick(2 * 60_000);
  await Promise.all([saving, deleting]);
  assert.deepEqual(order, ['PUT', 'DELETE']);
});

test('a deletion that hangs on a lost connection is given up, and doesn’t hold up everything after it', { timeout: 5_000 }, async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const order = [];
  globalThis.jarvis = (path, { method, signal }) => {
    order.push(`${method} ${path.split('/').at(-1)}`);
    return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('given up'))));
  };
  const deletions = createDeletions();
  await deletions.load('me');
  const one = assert.rejects(deletions.delete('c1'), /given up/);
  const all = assert.rejects(deleteAllHistory('me'), /given up/);
  await new Promise((resolve) => setImmediate(resolve)); // both are on their way
  context.mock.timers.tick(2 * 60_000);
  await Promise.all([one, all]);
  assert.deepEqual(order.sort(), ['DELETE c1', 'DELETE conversations']);

  // both can be tried again
  globalThis.jarvis = async () => Response.json({});
  await deletions.sendWaiting();
  assert.equal(deletions.hiddenFrom(later()).size, 0);
  await deleteAllHistory('me');
  await pushConversation(chat, 'me');
});

test('if the account can’t be reached, nothing says the chats are gone', async () => {
  globalThis.jarvis = async () => {
    throw new Error('offline');
  };
  let emptied = false;
  const stop = onHistoryCleared({ done: () => (emptied = true) });
  await writeLocalHistory('me', [chat]);
  await assert.rejects(deleteAllHistory('me'), /offline/);
  assert.equal(emptied, false);
  assert.equal((await readLocalHistory('me')).length, 1);
  stop();
});

/** An account that answers, or can't be reached; `heard` is what it was asked */
function account() {
  const heard = [];
  const answers = { online: true };
  globalThis.jarvis = async (path, { method }) => {
    if (!answers.online) throw new Error('offline');
    heard.push(`${method} ${path.split('/').at(-1)}`);
  };
  return { heard, answers };
}

test('a chat you delete is deleted from the account once: a new chat with the same id stays', async () => {
  // the server gives the extra chat of two devices, "Trip (other copy)", the same id each time (server/src/lib/save-chat.ts)
  const { heard } = account();
  const deletions = createDeletions();
  await deletions.load('me');
  await deletions.delete('c1');
  await deletions.sendWaiting();
  assert.deepEqual(heard, ['DELETE c1']);
  assert.equal(deletions.hiddenFrom(later()).has('c1'), false);
});

test('a list of your chats that was asked for before the deletion doesn’t bring the chat back', async () => {
  account();
  const deletions = createDeletions();
  await deletions.load('me');
  const asked = Date.now();
  const deleting = deletions.delete('c1');
  assert.equal(deletions.hiddenFrom(later()).has('c1'), true); // the account may not have heard about it yet
  await deleting;
  assert.equal(deletions.hiddenFrom(asked).has('c1'), true);
});

test('a chat you delete offline is deleted when the account can be reached, also after a restart', async () => {
  const { heard, answers } = account();
  answers.online = false;
  const deletions = createDeletions();
  await deletions.load('me');
  await assert.rejects(deletions.delete('c1'), /offline/);
  await assert.rejects(deletions.sendWaiting(), /offline/);
  assert.equal(deletions.hiddenFrom(later()).has('c1'), true);
  const restarted = createDeletions();
  await restarted.load('me');
  assert.equal(restarted.hiddenFrom(later()).has('c1'), true);
  answers.online = true;
  await restarted.sendWaiting();
  assert.deepEqual(heard, ['DELETE c1']);
  const again = createDeletions();
  await again.load('me');
  assert.equal(again.hiddenFrom(later()).size, 0);
});

test('a chat that is just being saved is deleted after that, and doesn’t wait for the others', async () => {
  const order = [];
  const saved = {};
  globalThis.jarvis = async (path, { method }) => {
    const id = path.split('/').at(-1);
    if (method === 'PUT') await new Promise((resolve) => (saved[id] = resolve));
    order.push(`${method} ${id}`);
  };
  const saving = [pushConversation(chat, 'me'), pushConversation({ ...chat, id: 'c2' }, 'me')];
  const deletions = createDeletions();
  await deletions.load('me');
  const deleting = deletions.delete('c1');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(order, []);
  saved.c1();
  await deleting;
  assert.deepEqual(order, ['PUT c1', 'DELETE c1']);
  saved.c2();
  await Promise.all(saving);
});

test('asking twice at the same moment deletes it once', async () => {
  const { heard } = account();
  const deletions = createDeletions();
  await deletions.load('me');
  await Promise.all([deletions.delete('c1'), deletions.sendWaiting()]);
  assert.deepEqual(heard, ['DELETE c1']);
});

test('another account’s deletions are its own', async () => {
  const { answers } = account();
  answers.online = false;
  const deletions = createDeletions();
  await deletions.load('me');
  await assert.rejects(deletions.delete('c1'), /offline/);
  await deletions.load('someone else');
  assert.equal(deletions.hiddenFrom(later()).size, 0);
  await deletions.load('me');
  assert.equal(deletions.hiddenFrom(later()).has('c1'), true);
  await deletions.forget();
  assert.equal(deletions.hiddenFrom(0).size, 0);
});
