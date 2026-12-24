/**
 * Stands in for expo-audio: a phone (or a browser) with one microphone, following expo-audio's own code
 * (AudioRecorder.swift, AudioRecorder.web.js). A recording has to be allowed, then prepared, and a call pauses it.
 * Import app-code.mjs first.
 */
import { useState, useSyncExternalStore } from 'react';

const { Platform } = await import('react-native');

const listeners = new Set();
const changed = () => listeners.forEach((listener) => listener());

/** What a test sees of the phone, and what it can make happen */
export const phone = {
  /** where sound comes out: 'loudspeaker', or 'earpiece' while the phone is set up to record */
  sound: 'loudspeaker',
  recordings: 0,
  recorder: null,
  get listening() {
    return Boolean(this.recorder?.isRecording);
  },
  /** someone calls: the system pauses the recording */
  call() {
    if (this.listening) this.recorder.state = 'paused';
    changed();
  },
  /** the microphone is pulled out: a browser's recording is over */
  unplug() {
    this.recorder.state = 'over';
    changed();
  },
  /** what the next steps of starting do: wait for these, or fail */
  permission: { granted: true },
  waitFor: null,
  /** what closing a recording waits for */
  closing: null,
  breaks: false,
  /** iOS records nothing for an app that starts in the background, and expo-audio's status says it does */
  refuses: false,
  /** the sound can't be switched over, for example during a call */
  soundStuck: false,
  reset() {
    Object.assign(this, { sound: 'loudspeaker', recordings: 0, recorder: null, permission: { granted: true }, waitFor: null, closing: null, breaks: false, refuses: false, soundStuck: false });
  },
};

class Recorder {
  state = 'new';
  uri = null;
  running = false;
  get isRecording() {
    return this.state === 'recording' && this.running;
  }
  async prepareToRecordAsync() {
    await phone.waitFor;
    if (phone.breaks) throw new Error('Failed to prepare recorder');
    this.state = 'prepared';
  }
  record() {
    if (phone.sound !== 'earpiece') throw new Error('Recording not allowed on iOS');
    if (this.state !== 'prepared' && this.state !== 'paused') return;
    phone.recordings++;
    phone.recorder = this;
    this.state = 'recording';
    this.running = !phone.refuses;
    changed();
  }
  async stop() {
    if (this.state !== 'recording' && this.state !== 'paused') {
      // nothing to stop: a phone is done at once, a browser waits for ever for the recording
      if (Platform.OS === 'web') await new Promise(() => {});
      return;
    }
    await phone.closing;
    this.state = 'stopped';
    this.uri = `file:///recording-${phone.recordings}.m4a`;
    changed();
  }
}

export const RecordingPresets = { HIGH_QUALITY: {} };
export async function requestRecordingPermissionsAsync() {
  await phone.waitFor;
  return phone.permission;
}
export async function setAudioModeAsync({ allowsRecording }) {
  if (phone.soundStuck) throw new Error('Session activation failed');
  phone.sound = allowsRecording ? 'earpiece' : 'loudspeaker';
}
export const useAudioRecorder = () => useState(() => new Recorder())[0];
export function useAudioRecorderState(recorder) {
  const isRecording = useSyncExternalStore(
    (listener) => (listeners.add(listener), () => listeners.delete(listener)),
    () => recorder.state === 'recording',
  );
  return { isRecording, durationMillis: 0, metering: undefined };
}
