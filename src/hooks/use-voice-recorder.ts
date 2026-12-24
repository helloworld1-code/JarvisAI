import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';

// Mono AAC at a speech-friendly rate keeps uploads small without hurting transcription.
const VOICE_RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 48000,
  isMeteringEnabled: true,
};

export const MAX_VOICE_RECORDING_MS = 120_000;

export class MicrophonePermissionError extends Error {
  constructor() {
    super('Jarvis needs microphone access. Allow it in Settings to use voice.');
  }
}

/** While recording, a phone plays sound through the earpiece; afterwards replies come out of the loudspeaker again */
const listening = () => setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
const listeningOver = () => setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });

/**
 * The microphone, for dictation and voice mode. A call, Siri or leaving the app ends a recording early: the phone
 * pauses it anyway, and might go on by itself much later. `onCutShort` then gets what was said so far (its file, once
 * it is ready). A browser tab in the background keeps recording.
 */
export function useVoiceRecorder(onCutShort?: (recording: Promise<string | null>) => void) {
  const recorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const state = useAudioRecorderState(recorder, 100);
  // the recording you asked for, from the tap on: `on` once the microphone is. Stopping it before that, while the phone
  // still asks for permission or gets ready, only lets go of it here, and `start` sees that and leaves the microphone off
  const takeRef = useRef<{ on: boolean } | null>(null);
  // starting and stopping take a moment, and set the phone up in opposite ways: each start waits for what is under way
  const busyRef = useRef<Promise<unknown>>(Promise.resolve());

  /** The recording's file, or null if there is none */
  const stop = useCallback(async () => {
    const take = takeRef.current;
    takeRef.current = null;
    if (!take?.on) return null;
    // in a browser, a recording that ended by itself (the microphone was pulled out) can't be stopped, and has no file
    const over = Platform.OS === 'web' && !recorder.isRecording;
    const close = async () => {
      try {
        if (!over) await recorder.stop();
      } finally {
        await listeningOver().catch(() => undefined);
      }
      return over ? null : recorder.uri;
    };
    const closed = close();
    busyRef.current = closed.catch(() => undefined);
    return closed;
  }, [recorder]);

  const cutShortRef = useRef(onCutShort);
  useEffect(() => {
    cutShortRef.current = onCutShort;
  });
  const endEarly = useCallback(() => {
    if (!takeRef.current?.on) return;
    const recording = stop();
    if (cutShortRef.current) cutShortRef.current(recording);
    else recording.catch(() => undefined);
  }, [stop]);

  const start = useCallback(() => {
    if (takeRef.current) return Promise.resolve();
    const take = { on: false };
    takeRef.current = take;
    const wanted = () => takeRef.current === take;

    const begin = async () => {
      if (!wanted()) return;
      try {
        const permission = await requestRecordingPermissionsAsync();
        if (!wanted()) return;
        if (!permission.granted) throw new MicrophonePermissionError();
        await listening();
        await recorder.prepareToRecordAsync();
        recorder.record();
        if (wanted()) {
          take.on = true;
          // the app was left while the microphone was getting ready, too early for the check below
          if (Platform.OS !== 'web' && AppState.currentState === 'background') endEarly();
          return;
        }
        // a browser has the microphone on since prepareToRecordAsync, and only a recording that has begun turns it off
        await recorder.stop();
      } catch (error) {
        if (wanted()) {
          takeRef.current = null;
          await listeningOver().catch(() => undefined);
          if (error instanceof MicrophonePermissionError) throw error;
          throw new Error('Jarvis couldn’t turn on the microphone. If a call or another app is using it, end that and try again.');
        }
      }
      await listeningOver().catch(() => undefined);
    };
    const started = busyRef.current.then(begin);
    busyRef.current = started.catch(() => undefined);
    return started;
  }, [recorder, endEarly]);

  // a call or Siri: the recording is no longer running, though nobody stopped it
  useEffect(() => {
    if (!state.isRecording && !recorder.isRecording) endEarly();
  }, [state.isRecording, recorder, endEarly]);

  // leaving the app; or coming back to a recording that never got going, because the app was left as it started
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background' || (next === 'active' && !recorder.isRecording)) endEarly();
    });
    return () => subscription.remove();
  }, [recorder, endEarly]);

  // leaving the screen
  useEffect(() => () => void stop().catch(() => undefined), [stop]);

  return {
    isRecording: state.isRecording,
    durationMillis: state.durationMillis,
    /** Input level in decibels (about -160 silent to 0 loudest), when the platform reports it. */
    metering: state.isRecording ? state.metering : undefined,
    start,
    stop,
  };
}

/** Maps a decibel reading to 0–1 for visuals; speech typically sits between -45 and -10 dB. */
export function normalizeMicLevel(decibels: number | undefined) {
  if (decibels === undefined || !Number.isFinite(decibels)) return 0;
  return Math.min(1, Math.max(0, (decibels + 50) / 40));
}

export function formatRecordingDuration(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
