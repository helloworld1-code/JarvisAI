// One chat on two devices: what a device shows when it reads your account's chats (src/lib/chat-history.ts). How the
// server keeps the messages of both is checked in server/scripts/check-data.ts.
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { mergeHistories } = await import('../src/lib/chat-history.ts');

/** The chat as it was saved at 10:`minute` */
const trip = (minute, synced, ...texts) => ({
  id: 'trip',
  title: 'Trip',
  messages: texts.map((content, index) => ({ role: index % 2 ? 'assistant' : 'user', content })),
  createdAt: '2026-12-24T10:00:00.000Z',
  updatedAt: `2026-12-24T10:${minute}:00.000Z`,
  synced,
});

test('a message that hasn’t reached your account isn’t thrown away for a later version from another device', () => {
  const here = trip('01', false, 'q1', 'a1', 'written offline');
  assert.deepEqual(mergeHistories([here], [trip('05', true, 'q1', 'a1', 'from the phone')]), [here]);
});

test('a chat that has reached it follows the later version', () => {
  const later = trip('05', true, 'q1', 'a1', 'from the phone');
  assert.deepEqual(mergeHistories([trip('01', true, 'q1', 'a1')], [later]), [later]);
});

test('the version saved here stays when the account has the same one: it still shows its pictures', () => {
  const here = trip('01', true, 'q1', 'a1');
  assert.equal(mergeHistories([here], [trip('01', true, 'q1', 'a1')])[0], here);
});

test('a chat deleted on another device goes here too, unless it was saved after the account was read', () => {
  const read = Date.parse('2026-12-24T10:30:00.000Z');
  assert.deepEqual(mergeHistories([trip('01', true, 'q1')], [], new Set(), read), []);
  assert.equal(mergeHistories([trip('30', true, 'q1')], [], new Set(), read).length, 1);
});
