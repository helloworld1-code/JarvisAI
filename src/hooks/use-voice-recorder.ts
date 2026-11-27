import { useCallback, useEffect, useRef } from 'react';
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

export function useVoiceRecorder() {
  const recorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const state = useAudioRecorderState(recorder, 100);
  const activeRef = useRef(false);

  const start = useCallback(async () => {
    if (activeRef.current) return;
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) throw new MicrophonePermissionError();
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    activeRef.current = true;
  }, [recorder]);

  // Stops recording and switches the audio session back to playback so spoken
  // replies come out of the loudspeaker instead of the earpiece.
  const stop = useCallback(async () => {
    if (!activeRef.current) return null;
    activeRef.current = false;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    return recorder.uri;
  }, [recorder]);

  useEffect(
    () => () => {
      if (activeRef.current) {
        activeRef.current = false;
        void recorder.stop().catch(() => undefined);
        void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      }
    },
    [recorder],
  );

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
