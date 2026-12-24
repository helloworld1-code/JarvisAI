// Leaving a chat while Jarvis is answering in it, and coming back (src/lib/pending-replies.ts)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createPendingReplies, TEMPORARY_CHAT } from '../src/lib/pending-replies.ts';

const asked = (content) => [{ role: 'user', content }];

/** The replies as the chat screen keeps them; `shown(chat)` is what that chat shows right now */
function chatScreen() {
  let states = {};
  const replies = createPendingReplies((next) => (states = next));
  return { replies, shown: (chat) => states[chat] };
}

test('come back to a chat, and its reply is still being written', () => {
  const { replies, shown } = chatScreen();
  const reply = replies.start('france', asked('Why bread?'), { text: '' });
  replies.update(reply, { text: 'Because' });
  replies.update(reply, { text: 'Because of' });
  assert.deepEqual(shown('france'), { live: { text: 'Because of' } });
  assert.deepEqual(replies.of('france').messages, asked('Why bread?'));
});

test('a chat never shows another chat’s reply', () => {
  const { replies, shown } = chatScreen();
  const card = replies.start('code', asked('Edit the README'), { text: 'Allow this change?' });
  const answer = replies.start('spain', asked('Bakeries?'), { text: '' });
  replies.update(answer, { text: 'Many' });
  assert.deepEqual(shown('spain'), { live: { text: 'Many' } });
  assert.deepEqual(shown('code'), { live: { text: 'Allow this change?' } });
  assert.equal(shown('a chat with no reply'), undefined);
  assert.equal(replies.of(null), null);
  replies.finish(card);
  assert.deepEqual(shown('spain'), { live: { text: 'Many' } });
});

test('a finished reply is gone, and a late update doesn’t bring it back', () => {
  const { replies, shown } = chatScreen();
  const reply = replies.start('france', asked('Why bread?'), { text: '' });
  replies.finish(reply);
  replies.update(reply, { text: 'too late' });
  assert.equal(shown('france'), undefined);
  assert.equal(replies.of('france'), null);
});

test('Undo on an earlier reply is kept when the reply on its way joins the chat', () => {
  const { replies } = chatScreen();
  const changed = { role: 'assistant', content: 'Changed the prices' };
  const undone = { role: 'assistant', content: 'Changed the prices (undone)' };
  const undo = (messages) => messages.map((turn) => (turn === changed ? undone : turn));
  // you pressed Undo first, and sent this while the files were being put back
  const reply = replies.start('shop', [changed, ...asked('Now the title')], { text: '' });
  replies.amend('shop', undo);
  assert.deepEqual(reply.messages, [undone, ...asked('Now the title')]);
  assert.deepEqual(replies.of('shop').messages, reply.messages);
  replies.amend(null, undo); // a chat with no reply on its way: nothing to do
  assert.equal(replies.of(null), null);
});

test('what the screen was given doesn’t change afterwards', () => {
  const given = [];
  const replies = createPendingReplies((next) => given.push(next));
  const reply = replies.start('france', asked('Why bread?'), { text: 'a' });
  replies.update(reply, { text: 'b' });
  assert.deepEqual(given[0].france, { live: { text: 'a' } });
  assert.notEqual(given[0], given[1]);
});

test('Stop stops the reply in that chat and no other', () => {
  const { replies, shown } = chatScreen();
  const france = replies.start('france', asked('Why bread?'), { text: 'Because' });
  const spain = replies.start('spain', asked('Bakeries?'), { text: 'Many' });
  replies.finish(spain); // it ended first: that must not take away france's Stop
  replies.stop('france');
  assert.equal(france.controller.signal.aborted, true);
  assert.equal(spain.controller.signal.aborted, false);
  // it stays until it has really ended, and what was written may be kept
  assert.equal(france.dropped, false);
  assert.deepEqual(shown('france'), { live: { text: 'Because' } });
});

test('deleting a chat stops its reply, and marks it so that nothing saves the chat again', () => {
  const { replies, shown } = chatScreen();
  const reply = replies.start('france', asked('Why bread?'), { text: 'Because' });
  replies.drop('france');
  assert.equal(reply.controller.signal.aborted, true);
  assert.equal(reply.dropped, true);
  assert.equal(shown('france'), undefined);
  replies.fail(reply, 'The connection dropped.');
  assert.equal(shown('france'), undefined);
  replies.drop('a chat with no reply');
});

test('a reply you left behind doesn’t end the next one in the same place', () => {
  const { replies, shown } = chatScreen();
  // leave a temporary chat, then ask something in a new one before the first has wound down
  const first = replies.start(TEMPORARY_CHAT, asked('One'), { text: '' });
  replies.drop(TEMPORARY_CHAT);
  const second = replies.start(TEMPORARY_CHAT, asked('Two'), { text: 'Second' });
  replies.update(first, { text: 'First' });
  replies.finish(first);
  replies.fail(first, 'Stopped');
  assert.deepEqual(shown(TEMPORARY_CHAT), { live: { text: 'Second' } });
  assert.equal(second.controller.signal.aborted, false);
});

test('a reply that failed while you were away says so when you come back, until you ask again', () => {
  const { replies, shown } = chatScreen();
  replies.fail(replies.start('france', asked('Why bread?'), { text: 'Bec' }), 'Jarvis is busy.');
  assert.equal(shown('france').failure, 'Jarvis is busy.');
  assert.equal(replies.of('france'), null); // nothing is being written: you can ask again
  replies.start('france', asked('Why bread?'), { text: '' });
  assert.deepEqual(shown('france'), { live: { text: '' } });
});

test('Retry has what you attached, also after you left the chat: the saved copy keeps only the names', () => {
  const { replies } = chatScreen();
  const photo = { kind: 'image', name: 'menu.jpg', mimeType: 'image/jpeg', uri: 'blob:1', base64: 'abc' };
  const question = { role: 'user', content: 'What is this?', attachments: [photo] };
  const earlier = [...asked('Hi'), { role: 'assistant', content: 'Hello' }];
  const saved = [...earlier, { ...question, attachments: [{ ...photo, base64: '' }] }];
  replies.fail(replies.start('france', [...earlier, question], { text: '' }), 'Jarvis is busy.');
  assert.deepEqual(replies.reopen('france', saved), [...earlier, question]);
  // the chat went on on another device, or was asked something else there
  for (const other of [[...saved, { role: 'assistant', content: 'A menu.' }], [...earlier, ...asked('What is this?')], [...earlier, ...asked('Bye')], []]) {
    assert.deepEqual(replies.reopen('france', other), other);
  }
  assert.deepEqual(replies.reopen('spain', saved), saved);
  assert.deepEqual(replies.reopen(null, []), []);
});

test('a chat you come back to while its reply is being written shows the messages the reply joins', () => {
  const { replies } = chatScreen();
  const { messages } = replies.start('france', asked('Why bread?'), { text: '' });
  assert.equal(replies.reopen('france', []), messages);
});

test('a failure goes away with its chat', () => {
  const { replies, shown } = chatScreen();
  replies.fail(replies.start('france', asked('Why bread?'), { text: '' }), 'Jarvis is busy.');
  replies.drop('france');
  assert.equal(shown('france'), undefined);
});

test('log out, and nothing is written any more: not in the temporary chat either', () => {
  const { replies, shown } = chatScreen();
  const chats = ['france', TEMPORARY_CHAT];
  const onTheirWay = chats.map((chat) => replies.start(chat, asked('?'), { text: '' }));
  replies.fail(replies.start('spain', asked('?'), { text: '' }), 'Jarvis is busy.');
  replies.dropAll();
  assert.deepEqual(onTheirWay.map((reply) => [reply.controller.signal.aborted, reply.dropped]), [[true, true], [true, true]]);
  assert.deepEqual([...chats, 'spain'].map(shown), [undefined, undefined, undefined]);
});

test('Delete all chats stops the saved chats’ replies, but not the temporary chat’s', () => {
  const { replies, shown } = chatScreen();
  const saved = ['france', 'spain'].map((chat) => replies.start(chat, asked('?'), { text: '' }));
  const temporary = replies.start(TEMPORARY_CHAT, asked('?'), { text: 'Still here' });
  replies.dropSaved();
  assert.deepEqual(saved.map((reply) => [reply.controller.signal.aborted, reply.dropped]), [[true, true], [true, true]]);
  assert.equal(temporary.controller.signal.aborted, false);
  assert.deepEqual(shown(TEMPORARY_CHAT), { live: { text: 'Still here' } });
});
