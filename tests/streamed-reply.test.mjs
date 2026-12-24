// A reply that ends before it is finished (src/lib/jarvis-chat.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { ReplyStoppedError, RunDetachedError, streamJarvisReply } = await import('../src/lib/jarvis-chat.ts');

/** Jarvis starts a reply; `then` gets the open connection, to end it as a test wants */
function jarvisWrites(events, then) {
  globalThis.streamingFetch = async () =>
    new Response(
      new ReadableStream({
        start(connection) {
          for (const event of events) connection.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
          setTimeout(() => then(connection), 5);
        },
      }),
    );
}
const ask = (signal) => streamJarvisReply([{ role: 'user', content: 'hi' }], { signal }, () => {});
// what iOS says when it has cut the app off in the background
const cutOff = (connection) => connection.error(new Error('fetch failed: The network connection was lost. (NSURLErrorDomain -1005)'));

test('the connection drops: it says so in plain words, not in the phone’s', async () => {
  jarvisWrites([{ t: 'c', v: 'Rome is' }], cutOff);
  await assert.rejects(ask(), { message: 'The connection to Jarvis dropped. Please try again.' });
});

test('you stop it: what was written so far is kept', async () => {
  const stop = new AbortController();
  jarvisWrites([{ t: 'c', v: 'Rome is' }], (connection) => {
    stop.abort();
    cutOff(connection);
  });
  await assert.rejects(ask(stop.signal), (error) => error instanceof ReplyStoppedError && error.partial.answer === 'Rome is');
});

test('the connection drops during research: it goes on on the server', async () => {
  const run = { type: 'plan_created', runId: 'r1', seq: 1, steps: [{ id: 's1', title: 'Look it up' }] };
  jarvisWrites([{ t: 'run', v: run }], cutOff);
  await assert.rejects(ask(), (error) => error instanceof RunDetachedError || assert.fail(String(error)));
});
