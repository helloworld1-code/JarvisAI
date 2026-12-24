// What the app sends along with a request (src/lib/api.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { apiFetch } = await import('../src/lib/api.ts');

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
