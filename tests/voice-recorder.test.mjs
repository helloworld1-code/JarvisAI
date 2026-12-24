// The microphone: when it is on, and what ends a recording (src/hooks/use-voice-recorder.ts)
import './app-code.mjs';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { openScreen, settle } from './app-hook.mjs';
import { phone } from './microphone.mjs';

const { Platform, comeBackToTheApp, leaveTheApp } = await import('react-native');
const { MicrophonePermissionError, useVoiceRecorder } = await import('../src/hooks/use-voice-recorder.ts');

let screen;
let handedOver;
beforeEach(async () => {
  phone.reset();
  Platform.OS = 'ios';
  handedOver = [];
  screen = await openScreen(() => useVoiceRecorder((recording) => handedOver.push(recording)));
});
afterEach(async () => {
  comeBackToTheApp();
  await screen.leave();
  Platform.OS = 'web';
});
const mic = () => screen.now();
/** Something the phone is still busy with (its permission question, getting ready), until `done()` */
function busy() {
  let done;
  phone.waitFor = new Promise((resolve) => (done = resolve));
  return async () => {
    done();
    await settle();
  };
}

test('it listens until you stop it, gives the recording back, and replies come out of the loudspeaker again', async () => {
  await mic().start();
  await settle();
  assert.equal(phone.listening, true);
  assert.equal(mic().isRecording, true);
  assert.equal(await mic().stop(), 'file:///recording-1.m4a');
  await settle();
  assert.equal(phone.listening, false);
  assert.equal(phone.sound, 'loudspeaker');
  assert.equal(handedOver.length, 0);
  assert.equal(await mic().stop(), null);
});

test('a second tap while it is starting does not start it twice', async () => {
  const done = busy();
  const taps = [mic().start(), mic().start()];
  await done();
  await Promise.all(taps);
  assert.equal(phone.recordings, 1);
});

test('stopped while the phone still asks for permission, it never listens', async () => {
  const done = busy();
  const starting = mic().start();
  assert.equal(await mic().stop(), null);
  await done();
  await starting;
  assert.equal(phone.recordings, 0);
  assert.equal(phone.sound, 'loudspeaker');
});

test('stopped while it is getting ready, the microphone ends up off', async () => {
  const starting = mic().start();
  await Promise.resolve();
  const done = busy();
  await settle();
  assert.equal(await mic().stop(), null);
  await done();
  await starting;
  assert.equal(phone.listening, false);
  assert.equal(phone.sound, 'loudspeaker');
});

test('stopped and started again in the meantime, it listens', async () => {
  const done = busy();
  const first = mic().start();
  await mic().stop();
  const second = mic().start();
  await done();
  await Promise.all([first, second]);
  await settle();
  assert.equal(phone.listening, true);
  assert.equal(phone.sound, 'earpiece');
  assert.match(await mic().stop(), /^file:/);
  assert.equal(phone.sound, 'loudspeaker');
});

test('the app is left while the microphone is getting ready: it does not listen behind your back', async () => {
  const done = busy();
  const starting = mic().start();
  leaveTheApp();
  await done();
  await starting;
  await settle();
  assert.equal(phone.listening, false);
  assert.equal(handedOver.length, 1);
});

test('what you said is kept when the sound can’t be switched back', async () => {
  await mic().start();
  await settle();
  phone.soundStuck = true;
  assert.equal(await mic().stop(), 'file:///recording-1.m4a');
});

test('muted and unmuted at once, it listens: the new recording waits until the last one is closed', async () => {
  await mic().start();
  await settle();
  let closed;
  phone.closing = new Promise((resolve) => (closed = resolve));
  const muted = mic().stop();
  const unmuted = mic().start();
  await settle();
  closed();
  assert.equal(await muted, 'file:///recording-1.m4a');
  await unmuted;
  await settle();
  assert.equal(phone.listening, true);
  assert.equal(phone.sound, 'earpiece');
  assert.equal(phone.recordings, 2);
});

test('when it can’t start, it says why in plain words, the loudspeaker is back and you can try again', async () => {
  phone.breaks = true;
  await assert.rejects(mic().start(), /couldn’t turn on the microphone/);
  assert.equal(phone.sound, 'loudspeaker');
  phone.breaks = false;
  phone.permission = { granted: false };
  await assert.rejects(mic().start(), MicrophonePermissionError);
  phone.permission = { granted: true };
  await mic().start();
  assert.equal(phone.listening, true);
});

test('a call ends the recording: what was said is handed over once, and the button works again', async () => {
  await mic().start();
  await settle();
  phone.call();
  await settle();
  assert.equal(handedOver.length, 1);
  assert.equal(await handedOver[0], 'file:///recording-1.m4a');
  assert.equal(phone.sound, 'loudspeaker');
  await mic().start();
  await settle();
  assert.equal(phone.listening, true);
  assert.equal(phone.recordings, 2);
  assert.equal(handedOver.length, 1);
});

test('leaving the app turns the microphone off and hands over what was said', async () => {
  await mic().start();
  await settle();
  leaveTheApp();
  await settle();
  assert.equal(phone.listening, false);
  assert.equal(handedOver.length, 1);
  comeBackToTheApp();
  await settle();
  assert.equal(handedOver.length, 1);
});

test('the permission question itself, which Android counts as leaving the app, ends nothing', async () => {
  const done = busy();
  const starting = mic().start();
  leaveTheApp();
  // the app is back before it gets the answer (ReactActivityDelegate.onResume)
  comeBackToTheApp();
  await done();
  await starting;
  await settle();
  assert.equal(phone.listening, true);
  assert.equal(handedOver.length, 0);
});

test('left before it could listen, it says so when you come back instead of waiting for ever', async () => {
  phone.refuses = true;
  await mic().start();
  comeBackToTheApp();
  await settle();
  assert.equal(handedOver.length, 1);
  phone.refuses = false;
  await mic().start();
  assert.equal(phone.listening, true);
});

test('a browser tab in the background keeps listening', async () => {
  await screen.leave();
  Platform.OS = 'web';
  screen = await openScreen(() => useVoiceRecorder((recording) => handedOver.push(recording)));
  await mic().start();
  await settle();
  leaveTheApp();
  await settle();
  assert.equal(phone.listening, true);
  assert.equal(handedOver.length, 0);
});

test('in a browser, a microphone pulled out ends the recording, and the button works again', async () => {
  await screen.leave();
  Platform.OS = 'web';
  screen = await openScreen(() => useVoiceRecorder((recording) => handedOver.push(recording)));
  await mic().start();
  await settle();
  phone.unplug();
  await settle();
  assert.equal(handedOver.length, 1);
  assert.equal(await handedOver[0], null);
  await mic().start();
  assert.equal(phone.listening, true);
});

test('leaving the screen turns the microphone off, even while it is starting', async () => {
  await mic().start();
  await screen.leave();
  assert.equal(phone.listening, false);
  assert.equal(phone.sound, 'loudspeaker');

  screen = await openScreen(() => useVoiceRecorder());
  const done = busy();
  const starting = mic().start();
  await screen.leave();
  await done();
  await starting;
  assert.equal(phone.listening, false);
  assert.equal(phone.sound, 'loudspeaker');
});
