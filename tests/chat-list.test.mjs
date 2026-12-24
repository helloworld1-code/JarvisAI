// The chat list on this device (src/hooks/use-chat-history.ts), when more than one thing happens at once
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { openScreen, settle } from './app-hook.mjs';
import { storage } from './device-storage.mjs';
import { browser } from './one-browser.mjs';

const { comeBackToTheApp } = await import('react-native');
const { deleteAllHistory, onHistoryCleared, readLocalHistory, writeLocalHistory } = await import('../src/lib/chat-history.ts');
const { useChatHistory } = await import('../src/hooks/use-chat-history.ts');

const asked = (content) => [{ role: 'user', content }];
const ids = (chats) => chats.map((chat) => chat.id).sort();

test('a chat you start while your chats are being deleted stays, and is saved after that', async () => {
  const { server, account, signIn } = browser({ ana: ['Rome', 'Taxes'], ben: [] });
  await signIn('ana');
  const chats = await openScreen(useChatHistory);
  let answer;
  server.hold = (method) => method === 'DELETE' && new Promise((resolve) => (answer = resolve));
  let gone;
  const stop = onHistoryCleared({ done: (chats) => (gone = [...chats].sort()) });
  const deleting = deleteAllHistory('ana');
  await settle();
  chats.now().saveConversation('New', 'New', asked('hi'));
  chats.now().saveConversation('Taxes', 'Taxes', asked('one more thing')); // an old one: it goes with the others
  answer();
  await deleting;
  await settle();
  assert.deepEqual(gone, ['Rome', 'Taxes']); // what the open chat and its reply go by
  assert.deepEqual(ids(chats.now().conversations), ['New']);
  assert.deepEqual(ids(await readLocalHistory('ana')), ['New']);
  comeBackToTheApp();
  await settle();
  assert.deepEqual(account('ana'), ['New']);
  stop();
  await chats.leave();
});

test('a chat written offline keeps its picture, also if the app refreshes twice at once', async () => {
  const { server, signIn } = browser({ ana: ['Rome'], ben: [] });
  const picture = { kind: 'image', name: 'menu.jpg', mimeType: 'image/jpeg', uri: 'blob:menu', base64: '' };
  await writeLocalHistory('ana', [
    { id: 'Menu', title: 'Menu', messages: [{ ...asked('What is this?')[0], attachments: [picture] }], createdAt: '2026-12-20T08:00:00.000Z', updatedAt: '2026-12-20T08:00:00.000Z', synced: false },
  ]);
  const held = { PUT: [], GET: [] };
  server.hold = (method) => new Promise((resolve) => held[method].push(resolve));
  const letGo = async (method) => {
    held[method].splice(0).forEach((resolve) => resolve());
    await settle();
  };
  await signIn('ana');
  const chats = await openScreen(useChatHistory);
  comeBackToTheApp(); // the second refresh, while the first is still sending the chat
  await settle();
  await letGo('PUT');
  await letGo('GET');
  assert.deepEqual(ids(chats.now().conversations), ['Menu', 'Rome']);
  assert.deepEqual(chats.now().conversations.find((chat) => chat.id === 'Menu').messages[0].attachments, [picture]);
  assert.deepEqual(server.log.filter((request) => request.startsWith('PUT')), ['PUT Menu']);
  await chats.leave();
});

test('more chats than the browser has room for: those your account doesn’t have yet are kept, and as many others as fit', async () => {
  const { server, signIn } = browser({ ana: [], ben: [] });
  const long = (id, minute, synced) => ({
    id,
    title: id,
    messages: asked('x'.repeat(1_000)),
    createdAt: '2026-12-20T08:00:00.000Z',
    updatedAt: `2026-12-20T08:${minute}:00.000Z`,
    synced,
  });
  const saved = Array.from({ length: 8 }, (_, index) => long(`saved ${index}`, 10 + index, true));
  storage.room = 6_000;
  server.online = false;
  await writeLocalHistory('ana', [long('unsent, the oldest', '01', false), ...saved]);
  const kept = ids(await readLocalHistory('ana'));
  assert.deepEqual(kept, ['saved 4', 'saved 5', 'saved 6', 'saved 7', 'unsent, the oldest']);

  // and so in the app: what you wrote offline is there after a restart
  await signIn('ana');
  const chats = await openScreen(useChatHistory);
  chats.now().saveConversation('Written offline', 'Written offline', asked('y'.repeat(1_000)));
  await settle();
  await chats.leave();
  const again = await openScreen(useChatHistory);
  assert.ok(['unsent, the oldest', 'Written offline'].every((id) => ids(again.now().conversations).includes(id)), ids(again.now().conversations).join(', '));
  await again.leave();
});
