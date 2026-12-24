// What waits until you are back in the app (src/lib/on-screen.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { settle } from './app-hook.mjs';

const { Platform, comeBackToTheApp, leaveTheApp } = await import('react-native');
const { whenOnScreen } = await import('../src/lib/on-screen.ts');

afterEach(() => {
  comeBackToTheApp();
  Platform.OS = 'web';
});
async function went() {
  let gone = false;
  void whenOnScreen().then(() => (gone = true));
  await settle();
  return { atOnce: gone, now: () => gone };
}

test('with the app on the screen there is no wait', async () => {
  Platform.OS = 'ios';
  assert.equal((await went()).atOnce, true);
});

test('on a phone that left the app, it waits until you are back', async () => {
  Platform.OS = 'ios';
  leaveTheApp();
  const upload = await went();
  assert.equal(upload.atOnce, false);
  leaveTheApp();
  await settle();
  assert.equal(upload.now(), false);
  comeBackToTheApp();
  await settle();
  assert.equal(upload.now(), true);
});

test('a browser tab in the background goes on', async () => {
  leaveTheApp();
  assert.equal((await went()).atOnce, true);
});
