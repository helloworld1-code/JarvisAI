// Someone else signs in in the same browser, while something of the last person is still on its way
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { openScreen, settle } from './app-hook.mjs';
import { browser } from './one-browser.mjs';

const { comeBackToTheApp } = await import('react-native');
const { deleteAllHistory, readLocalHistory } = await import('../src/lib/chat-history.ts');
const { useChatHistory } = await import('../src/hooks/use-chat-history.ts');
const { useChatProjects } = await import('../src/hooks/use-chat-projects.ts');

const asked = (content) => [{ role: 'user', content }];
const ids = (items) => items.map((item) => item.id).sort();

test('Delete all chats, log out while it waits, and the next person’s chats stay', async () => {
  const { server, account, signIn } = browser({ ana: ['Rome'], ben: ['Cooking', 'Garden'] });
  await signIn('ana');
  const chats = await openScreen(useChatHistory);
  let uploaded;
  server.hold = (method) => method === 'PUT' && new Promise((resolve) => (uploaded = resolve));
  chats.now().saveConversation('Rome', 'Rome', asked('And the trains?'));
  const deleting = assert.rejects(deleteAllHistory('ana'), /another account/);
  await signIn(null);
  await signIn('ben');
  uploaded();
  await deleting;
  assert.deepEqual(account('ben'), ['Cooking', 'Garden']);
  assert.deepEqual(account('ana'), ['Rome']);
  await chats.leave();
});

test('someone signs in in another tab: this one mixes nothing up before it notices', async () => {
  const { server, account, signIn, signInElsewhere } = browser({ ana: ['Rome', 'Taxes'], ben: ['Cooking'] });
  await signIn('ana');
  const chats = await openScreen(useChatHistory);
  server.online = false;
  chats.now().saveConversation('Written offline', 'Written offline', asked('hi'));
  chats.now().deleteConversation('Taxes');
  await settle();

  server.online = true;
  signInElsewhere('ben');
  comeBackToTheApp();
  await settle();
  chats.now().saveConversation('Written just now', 'Written just now', asked('hi'));
  await settle();
  assert.deepEqual(account('ben'), ['Cooking']);
  const hers = ['Rome', 'Written just now', 'Written offline'];
  assert.deepEqual(ids(chats.now().conversations), hers);
  assert.deepEqual(ids(await readLocalHistory('ana')), hers);

  // nothing is lost: it all reaches Ana's account when she is back
  signInElsewhere('ana');
  comeBackToTheApp();
  await settle();
  assert.deepEqual(account('ana').sort(), hers);
  await chats.leave();
});

test('…nor the projects', async () => {
  const { server, account, signIn, signInElsewhere } = browser({ ana: ['House'], ben: ['Shop'] });
  await signIn('ana');
  const projects = await openScreen(useChatProjects);
  server.online = false;
  projects.now().saveProject('Made offline', 'Made offline', '');
  await settle();
  server.online = true;
  signInElsewhere('ben');
  comeBackToTheApp();
  await settle();
  assert.deepEqual(account('ben'), ['Shop']);
  assert.deepEqual(ids(projects.now().projects), ['House', 'Made offline']);
  await projects.leave();
});

test('…nor the Library', async () => {
  const { deleteRemoteSavedReply, fetchRemoteSavedReplies, pushSavedReply } = await import('../src/lib/saved-replies.ts');
  const { account, signInElsewhere } = browser({ ana: [], ben: ['Recipe'] });
  signInElsewhere('ben');
  await assert.rejects(fetchRemoteSavedReplies('ana'), /another account/);
  await assert.rejects(pushSavedReply({ sourceKey: 'hers' }, 'ana'), /another account/);
  await assert.rejects(deleteRemoteSavedReply('Recipe', 'ana'), /another account/);
  assert.deepEqual(account('ben'), ['Recipe']);
});

test('a screen that is gone writes nothing any more', async () => {
  const { server, signIn } = browser({ ana: ['Rome'], ben: [] });
  await signIn('ana');
  let answer;
  server.hold = () => new Promise((resolve) => (answer = resolve));
  const chats = await openScreen(useChatHistory);
  await chats.leave();
  answer();
  await settle();
  assert.deepEqual(await readLocalHistory('ana'), []);
});
