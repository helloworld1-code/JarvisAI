// Saving a chat from the terminal, and what it says about your limits
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { newChat, saveChat } from '../lib/chats.js';
import { usageLines, usageShort } from '../lib/usage.js';

/** Jarvis's server: gives these answers in turn and keeps what it was sent */
function server(...statuses) {
  const sent = [];
  return { sent, put: async (path, body) => (sent.push({ path, ...body }), { status: statuses.shift() ?? 200 }) };
}
const chatWith = (...texts) => ({ ...newChat('chat'), turns: texts.map((content, index) => ({ role: index % 2 ? 'assistant' : 'user', content })) });

test('the first save names the chat; later ones leave the name and project you gave it in the app', async () => {
  const { sent, put } = server();
  const chat = chatWith('Plan a trip to Rome', 'Sure.');
  assert.equal(await saveChat(put, chat), true);
  assert.deepEqual([sent[0].title, sent[0].projectId, sent[0].path], ['Plan a trip to Rome', null, `/api/conversations/${chat.id}`]);
  await saveChat(put, chat);
  assert.equal('title' in sent[1] || 'projectId' in sent[1], false);
  assert.equal(sent[1].messages.length, 2);
});

test('a first save that failed names the chat the next time', async () => {
  const { sent, put } = server(503);
  const chat = chatWith('Plan a trip', 'Sure.');
  assert.equal(await saveChat(put, chat), false);
  assert.equal(await saveChat(put, chat), true);
  assert.equal(sent[1].title, 'Plan a trip');
});

test('a chat that was deleted in the app and goes on here is saved as a chat again', async () => {
  const { sent, put } = server(200, 404, 200);
  const chat = chatWith('Plan a trip', 'Sure.');
  await saveChat(put, chat);
  assert.equal(await saveChat(put, chat), true);
  assert.equal(sent[2].title, 'Plan a trip');
});

test('a chat without messages isn’t saved', async () => {
  const { sent, put } = server();
  assert.equal(await saveChat(put, newChat('chat')), true);
  assert.equal(sent.length, 0);
});

const resetsAt = '2026-12-25T18:00:00.000Z';
test('it shows both limits, and when each resets', () => {
  const both = { used: 50, cap: 200, resetsAt, week: { used: 200, cap: 2_000, resetsAt } };
  assert.equal(usageShort(both), '25% of 5h, 10% of week used');
  const [first, second, ...more] = usageLines(both);
  assert.match(first, /^You’ve used 25% of your 5-hour Jarvis limit\. It resets at /);
  assert.match(second, /^You’ve used 10% of your weekly Jarvis limit\. It resets \w+ at /);
  assert.equal(more.length, 0);
});

test('nothing used yet, more than the limit, and a server that doesn’t send the week', () => {
  assert.deepEqual(usageLines({ used: 0, cap: 200, resetsAt: null }), ['You’ve used 0% of your 5-hour Jarvis limit.']);
  assert.equal(usageShort({ used: 300, cap: 200, resetsAt }), '100% of 5h used');
});
