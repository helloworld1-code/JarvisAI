// What a menu's row opens (the camera, a file picker, another sheet), and when (src/hooks/use-after-close.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { openScreen } from './app-hook.mjs';

const { Platform } = await import('react-native');
const { useAfterClose } = await import('../src/hooks/use-after-close.ts');

afterEach(() => {
  Platform.OS = 'web';
});

/** A menu, and what happened to it in order */
async function openMenu(system) {
  Platform.OS = system;
  const happened = [];
  const menu = await openScreen(() => useAfterClose(() => happened.push('menu closes')));
  return { happened, menu };
}

test('on an iPhone the camera waits until the menu has gone, and opens once', async () => {
  const { happened, menu } = await openMenu('ios');
  menu.now().run(() => happened.push('camera'));
  assert.deepEqual(happened, ['menu closes']);
  menu.now().onDismissed();
  assert.deepEqual(happened, ['menu closes', 'camera']);
  menu.now().onDismissed(); // the menu opened and closed again, with nothing picked
  assert.deepEqual(happened, ['menu closes', 'camera']);
  await menu.leave();
});

test('a second tap while the menu closes does nothing', async () => {
  const { happened, menu } = await openMenu('ios');
  menu.now().run(() => happened.push('camera'));
  menu.now().run(() => happened.push('files'));
  menu.now().onDismissed();
  menu.now().onDismissed();
  assert.deepEqual(happened, ['menu closes', 'camera']);
  await menu.leave();
});

test('an iPhone that never says the menu has gone still opens the camera, once', async (t) => {
  const { happened, menu } = await openMenu('ios');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  menu.now().run(() => happened.push('camera'));
  t.mock.timers.tick(500);
  assert.deepEqual(happened, ['menu closes']);
  t.mock.timers.tick(500);
  assert.deepEqual(happened, ['menu closes', 'camera']);
  menu.now().onDismissed();
  t.mock.timers.tick(5000);
  assert.deepEqual(happened, ['menu closes', 'camera']);
  t.mock.timers.reset();
  await menu.leave();
});

test('leaving the screen first opens nothing', async (t) => {
  const { happened, menu } = await openMenu('ios');
  menu.now().run(() => happened.push('camera'));
  await menu.leave();
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(happened, ['menu closes']);
});

test('everywhere else the menu closes and the camera opens at once', async () => {
  for (const system of ['android', 'web']) {
    const { happened, menu } = await openMenu(system);
    menu.now().run(() => happened.push('camera'));
    assert.deepEqual(happened, ['menu closes', 'camera'], system);
    menu.now().onDismissed();
    assert.deepEqual(happened, ['menu closes', 'camera'], system);
    await menu.leave();
  }
});
