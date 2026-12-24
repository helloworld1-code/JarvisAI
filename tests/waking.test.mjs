// Jarvis's free server sleeps when nobody visits, and takes up to a minute to start (src/lib/waking.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

process.env.JARVIS_API_ORIGIN = 'https://server.test';
process.env.JARVIS_PROXY_SECRET = 'not-a-real-secret';
const { forwardToApi } = await import('../src/lib/server/forward-to-api.ts');
const { apiFetch } = await import('../src/lib/api.ts');
const { streamJarvisReply } = await import('../src/lib/jarvis-chat.ts');
const { wakeUp } = await import('../src/lib/waking.ts');

const WAKING = { error: 'Jarvis’s server is waking up. Try again in a moment.', waking: true };
const waking = () => Response.json(WAKING, { status: 503 });
beforeEach(() => (wakeUp.waitMs = 5));

test('the website: the hosting’s own answers while the server starts become one clear answer', async () => {
  for (const status of [429, 502, 503, 504]) {
    globalThis.fetch = async () => new Response('Too Many Requests', { status, headers: { 'content-type': 'text/plain' } });
    const answer = await forwardToApi(new Request('https://site.test/api/me'));
    assert.equal(answer.status, 503, String(status));
    assert.deepEqual(await answer.json(), WAKING);
  }
});

test('the website: no answer at all looks the same, but a POST may have been handled, so the app is not told to repeat it', async () => {
  globalThis.fetch = async () => {
    throw new Error('no answer');
  };
  const ask = async (method) => (await forwardToApi(new Request('https://site.test/api/me', { method }))).json();
  for (const method of ['GET', 'PUT', 'DELETE']) assert.deepEqual(await ask(method), WAKING, method);
  assert.deepEqual(await ask('POST'), { error: WAKING.error });
});

test('the website: the server’s own answers pass through as they are', async () => {
  for (const status of [200, 401, 429, 502, 503]) {
    globalThis.fetch = async () => Response.json({ error: 'its own words' }, { status });
    const answer = await forwardToApi(new Request('https://site.test/api/me'));
    assert.equal(answer.status, status);
    assert.deepEqual(await answer.json(), { error: 'its own words' });
  }
});

test('a request waits for the server and tries again', async () => {
  const answers = [waking, waking, () => Response.json({ ok: true })];
  globalThis.fetch = async () => answers.shift()();
  assert.deepEqual(await (await apiFetch('/api/conversations')).json(), { ok: true });
  assert.equal(answers.length, 0);
});

test('it gives up in the end, and says why', async () => {
  let asked = 0;
  globalThis.fetch = async () => (asked++, waking());
  await assert.rejects(apiFetch('/api/conversations'), { message: WAKING.error, status: 503 });
  assert.equal(asked, wakeUp.tries);
});

test('another error isn’t tried again', async () => {
  let asked = 0;
  globalThis.fetch = async () => (asked++, Response.json({ error: 'No.' }, { status: 503 }));
  await assert.rejects(apiFetch('/api/conversations'), { message: 'No.' });
  assert.equal(asked, 1);
});

const written = (...events) => new Response(events.map((event) => `${JSON.stringify(event)}\n`).join(''));

test('a message waits too, says so meanwhile, and is answered', async () => {
  const answers = [waking, () => written({ t: 'c', v: 'Rome' }, { t: 'done', model: 'm' })];
  globalThis.streamingFetch = async () => answers.shift()();
  const said = [];
  const { reply } = await streamJarvisReply([{ role: 'user', content: 'hi' }], {}, (progress) => said.push(progress.activity));
  assert.equal(reply, 'Rome');
  assert.equal(said[0], 'Jarvis is waking up');
  assert.equal(said.at(-1), null);
});

test('Stop works while it waits', async () => {
  wakeUp.waitMs = 60_000;
  globalThis.streamingFetch = async () => waking();
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 5);
  await assert.rejects(streamJarvisReply([{ role: 'user', content: 'hi' }], { signal: stop.signal }, () => {}), { name: 'ReplyStoppedError' });
});
