// What the app sends along with a request, and what it says when one fails (src/lib/api.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { apiFetch, errorMessage } = await import('../src/lib/api.ts');

test('a request says whose data it is about, if the app gives it: the server refuses it once someone else is signed in', async () => {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push(init.headers);
    return Response.json({});
  };
  await apiFetch('/api/conversations', { method: 'DELETE', owner: 'ana' });
  await apiFetch('/api/me');
  assert.deepEqual(sent, [{ 'x-jarvis-user': 'ana' }, {}]);
});

test('too many requests: it says to wait, unless the server gives its own reason', () => {
  assert.match(errorMessage(null, 429), /Wait a minute, then try again/);
  assert.equal(errorMessage({ error: 'Jarvis is still busy with your last recording.' }, 429), 'Jarvis is still busy with your last recording.');
  assert.match(errorMessage({ limit: true, resetsAt: '2026-12-24T18:00:00.000Z' }, 429), /these 5 hours. It resets at/);
});
