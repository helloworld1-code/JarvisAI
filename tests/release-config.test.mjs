// The settings a release build bakes into the app (scripts/check-release-config.mjs)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { askServer, releaseProblems } from '../scripts/check-release-config.mjs';

const GOOD = {
  EXPO_PUBLIC_API_URL: 'https://jarvisai.expo.app',
  EXPO_PUBLIC_TURNSTILE_SITE_KEY: '0x4AAAAAAAexampleKey_00',
};
const problemsWith = (changes) => releaseProblems({ ...GOOD, ...changes });

test('a public https address and a real site key are fine', () => {
  assert.deepEqual(releaseProblems(GOOD), []);
  assert.deepEqual(problemsWith({ EXPO_PUBLIC_API_URL: 'https://jarvisai.expo.app/' }), []);
  assert.deepEqual(problemsWith({ EXPO_PUBLIC_MEDIA_URL: 'https://media.jarvisai.app/files' }), []);
});

test('a missing server address stops the build: the app would look for the server on the phone itself', () => {
  for (const value of [undefined, '', '  ']) {
    assert.match(problemsWith({ EXPO_PUBLIC_API_URL: value }).join(), /EXPO_PUBLIC_API_URL is not set/);
  }
});

test('an address a phone can’t reach over the internet stops the build', () => {
  for (const host of ['localhost:4000', '127.0.0.1', '[::1]:4000', '0.0.0.0', '192.168.1.20:4000', '10.0.2.2', 'mac.local', 'api.localhost', 'jarvis']) {
    assert.match(problemsWith({ EXPO_PUBLIC_API_URL: `https://${host}` }).join(), /can’t reach/, host);
  }
});

test('an address without https, or that is no address, stops the build', () => {
  assert.match(problemsWith({ EXPO_PUBLIC_API_URL: 'http://jarvisai.expo.app' }).join(), /https/);
  assert.match(problemsWith({ EXPO_PUBLIC_API_URL: 'jarvisai.expo.app' }).join(), /not a web address/);
  assert.match(problemsWith({ EXPO_PUBLIC_MEDIA_URL: 'http://media.jarvisai.app' }).join(), /EXPO_PUBLIC_MEDIA_URL.*https/);
});

test('the address is the server alone: the app adds /api to it', () => {
  for (const extra of ['/api', '/?x=1', '/#top']) {
    assert.match(problemsWith({ EXPO_PUBLIC_API_URL: `https://jarvisai.expo.app${extra}` }).join(), /adds \/api itself/, extra);
  }
  assert.match(problemsWith({ EXPO_PUBLIC_API_URL: 'https://me:secret@jarvisai.expo.app' }).join(), /password/);
});

test('without a real security-check key nobody could sign in, and the key is never printed', () => {
  assert.match(problemsWith({ EXPO_PUBLIC_TURNSTILE_SITE_KEY: '' }).join(), /EXPO_PUBLIC_TURNSTILE_SITE_KEY is not set/);
  const testKey = '1x00000000000000000000AA';
  const said = problemsWith({ EXPO_PUBLIC_TURNSTILE_SITE_KEY: testKey }).join();
  assert.match(said, /test key/);
  assert.ok(!said.includes(testKey));
});

test('the secret key of the security check never gets into an app, and is not printed', () => {
  // Cloudflare shows it right beside the site key; it is longer (35 characters, not 24)
  const secret = '0x4AAAAAAA'.padEnd(35, 'x');
  const said = problemsWith({ EXPO_PUBLIC_TURNSTILE_SITE_KEY: secret }).join();
  assert.match(said, /looks like the secret key/);
  assert.ok(!said.includes(secret));
});

test('a space or line break around a setting stops the build, because it would be built in as it is', () => {
  for (const [name, value] of Object.entries({ ...GOOD, EXPO_PUBLIC_MEDIA_URL: 'https://media.jarvisai.app' })) {
    for (const spoiled of [`${value}\n`, ` ${value}`]) {
      assert.match(problemsWith({ [name]: spoiled }).join(), new RegExp(`${name} has a space or line break`));
    }
  }
});

const page = (status, type) => async () => new Response('{}', { status, headers: { 'content-type': type } });

test('only JarvisAI’s own server is accepted: signed out, it answers 401 with JSON', async () => {
  let asked;
  const right = await askServer('https://jarvisai.expo.app/', async (url) => {
    asked = url;
    return page(401, 'application/json; charset=utf-8')();
  });
  assert.equal(asked, 'https://jarvisai.expo.app/api/me');
  assert.equal(right, 'right');
  assert.equal(await askServer('https://example.com', page(404, 'text/html')), 'wrong');
  assert.equal(await askServer('https://example.com', page(200, 'text/html')), 'wrong');
  assert.equal(await askServer('https://example.com', page(401, 'text/html')), 'wrong');
});

test('a server that is asleep, busy or unreachable says nothing about the address', async () => {
  for (const status of [429, 502, 503, 504]) assert.equal(await askServer('https://jarvisai.expo.app', page(status, 'text/html')), 'no answer');
  const offline = async () => {
    throw new TypeError('fetch failed');
  };
  assert.equal(await askServer('https://jarvisai.expo.app', offline), 'no answer');
});
