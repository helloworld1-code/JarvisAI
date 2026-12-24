/** Which screens the session allows (src/hooks/use-session-screens.ts). Better Auth's own states are used as it sets them. */
import assert from 'node:assert/strict';
import test from 'node:test';

import './app-code.mjs';
import { openScreen, settle } from './app-hook.mjs';
import { useState } from 'react';

const { useSessionScreens } = await import('../src/hooks/use-session-screens.ts');

// what Better Auth's useSession says: "pending" means it asks the server and knows nobody (session-atom.mjs)
const ASKING = { isPending: true, userId: null };
const NOBODY = { isPending: false, userId: null };
const ANA = { isPending: false, userId: 'ana' };
const BEN = { isPending: false, userId: 'ben' };

/** The layout with a session and a route that the test can change */
async function layout(session, route, returnTo = null) {
  let change;
  const screen = await openScreen(() => {
    const [now, set] = useState({ ...session, route, returnTo });
    change = set;
    return useSessionScreens(now);
  });
  return {
    now: screen.now,
    leave: screen.leave,
    async becomes(next) {
      change((old) => ({ ...old, ...next }));
      await settle();
      return screen.now();
    },
  };
}

test('no screen shows before the first answer', async () => {
  const app = await layout(ASKING, 'register');
  assert.equal(app.now().ready, false);
  assert.equal((await app.becomes(NOBODY)).ready, true);
  await app.leave();
});

test('coming back to the app or the tab keeps the sign-up form you were filling in', async () => {
  for (const route of ['register', 'login', 'forgot-password', 'reset-password', 'terms']) {
    const app = await layout(NOBODY, route);
    // Better Auth rechecks a signed-out session then, and says it is loading again
    const before = app.now();
    assert.deepEqual(before, { ready: true, redirectTo: null, covered: false, visit: before.visit }, route);
    assert.deepEqual(await app.becomes(ASKING), before, route);
    assert.deepEqual(await app.becomes(NOBODY), before, route);
    await app.leave();
  }
});

test('just signed in: home waits under the loading face until the answer is here, and never bounces to sign-in', async () => {
  const app = await layout(NOBODY, 'login');
  await app.becomes(ASKING);
  const waiting = await app.becomes({ route: '(tabs)' });
  assert.deepEqual([waiting.ready, waiting.redirectTo, waiting.covered], [true, null, true]);
  const home = await app.becomes(ANA);
  assert.deepEqual([home.ready, home.redirectTo, home.covered], [true, null, false]);
  await app.leave();
});

test('signed out, only the sign-in screens and the open pages; signed in, not the sign-in screens', async () => {
  const goes = async (session, route, returnTo) => {
    const app = await layout(session, route, returnTo);
    const { redirectTo, covered } = app.now();
    await app.leave();
    // the screen you're about to leave is never seen
    assert.equal(covered, redirectTo !== null, `${route} is covered only on the way out`);
    return redirectTo;
  };
  for (const route of ['', '(tabs)', 'settings', 'library', 'profile']) assert.equal(await goes(NOBODY, route), '/login', route);
  for (const route of ['login', 'register', 'forgot-password', 'desktop-signin']) {
    assert.equal(await goes(NOBODY, route), null, route);
    assert.equal(await goes(ANA, route), '/', route);
  }
  // a password-reset link works even while signed in
  assert.equal(await goes(ANA, 'reset-password'), null);
  for (const route of ['terms', 'privacy', 'verified', 'connect-desktop']) {
    assert.equal(await goes(NOBODY, route), null, route);
    assert.equal(await goes(ANA, route), null, route);
  }
  // signed in while the Jarvis CLI's connect page was waiting
  assert.equal(await goes(ANA, 'login', '/connect-desktop?x=1'), '/connect-desktop?x=1');
});

test('every screen starts anew when someone signs in, so nothing of the last person or the last visit is left', async () => {
  const app = await layout(ASKING, '(tabs)');
  const first = (await app.becomes(ANA)).visit;
  // the same person, checked again
  assert.equal((await app.becomes({ ...ANA })).visit, first);
  // signed out: the sign-in screen that opened stays as it is, with what it says
  assert.equal((await app.becomes({ ...NOBODY, route: 'login' })).visit, first);
  assert.equal((await app.becomes(ASKING)).visit, first);
  // the same person again: the home screen that was left open under the sign-in screen goes
  const second = (await app.becomes(ANA)).visit;
  assert.notEqual(second, first);
  // someone else, signed in from another tab
  assert.notEqual((await app.becomes({ ...BEN, route: '(tabs)' })).visit, second);
  await app.leave();
});
