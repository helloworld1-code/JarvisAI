import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Speech from 'expo-speech';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaterialFallback } from '@/components/glass';
import { DotGrid } from '@/components/dot-grid';
import { usePip } from '@/components/pip/use-pip';
import { VoiceCaptions } from '@/components/voice/voice-captions';
import { VoiceControls } from '@/components/voice/voice-controls';
import { VoicePickerSheet } from '@/components/voice/voice-picker-sheet';
import { VoiceStateLabel } from '@/components/voice/voice-state-label';
import { VoiceTopBar } from '@/components/voice/voice-top-bar';
import { VoiceVisual } from '@/components/voice/voice-visual';
import { MAX_VOICE_RECORDING_MS, MicrophonePermissionError, normalizeMicLevel, useVoiceRecorder } from '@/hooks/use-voice-recorder';
import { transcribeRecording } from '@/lib/jarvis-voice';
import { whenOnScreen } from '@/lib/on-screen';
import { TONES, accentName, speakAsJarvis, useSpeakingVoice } from '@/lib/speaking-voice';
import { FONT, usePipColors } from '@/theme/pip';

export type VoiceTurnResult = { ok: true; reply: string } | { ok: false; error: string };
type VoicePhase = 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error';

type VoiceModeOverlayProps = {
  reduceMotion: boolean;
  temporary: boolean;
  onSubmit: (text: string) => Promise<VoiceTurnResult>;
  toSpeech: (reply: string) => string;
  onClose: () => void;
};

// Below this input level the room counts as quiet; after speech, this much quiet sends the turn.
const SILENCE_DB = -38;
const SILENCE_MS = 1400;

/**
 * Hands-free voice chat with Pip (VoiceModeScreen in the spec): full screen on phones, a centred card over the dimmed
 * chat on wider windows. Top bar, Pip large in the middle as the state display, the state label and captions under
 * him, and Mute / End at the bottom. Pip reads along while you speak and grows a little with your voice, spins while
 * connecting and thinking, and talks while the reply is read aloud. A pause sends your turn; tap Pip to send now,
 * interrupt, unmute or retry. Your turns and Jarvis's replies go into the current chat (onSubmit sends them).
 */
export function VoiceModeOverlay({ reduceMotion, temporary, onSubmit, toSpeech, onClose }: VoiceModeOverlayProps) {
  const insets = useSafeAreaInsets();
  const c = usePipColors();
  const { width, height } = useWindowDimensions();
  const pip = usePip();
  const [phase, setPhase] = useState<VoicePhase>('listening');
  const [muted, setMuted] = useState(false);
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<'mic' | 'turn'>('turn');
  const mountedRef = useRef(true);
  const mutedRef = useRef(false);
  const busyRef = useRef(false);
  const speechDetectedRef = useRef(false);
  const onSubmitRef = useRef(onSubmit);
  const spokenRef = useRef(0);

  // a call, Siri or leaving the app: Jarvis stops listening until you unmute, and half a sentence isn't sent
  const microphoneOff = useCallback(() => {
    mutedRef.current = true;
    setMuted(true);
  }, []);
  const onCutShort = useCallback(
    (recording: Promise<string | null>) => {
      void recording.catch(() => null);
      microphoneOff();
    },
    [microphoneOff],
  );
  const voice = useVoiceRecorder(onCutShort);
  const { start: startRecording, stop: stopRecording } = voice;

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  const listen = useCallback(async () => {
    if (!mountedRef.current) return;
    setError(null);
    setPhase('listening');
    speechDetectedRef.current = false;
    if (mutedRef.current) return;
    try {
      await startRecording();
    } catch (cause) {
      if (!mountedRef.current) return;
      setPhase('error');
      setErrorKind('mic');
      setError(cause instanceof MicrophonePermissionError || cause instanceof Error ? cause.message : 'Jarvis could not start listening.');
    }
  }, [startRecording]);

  const finishTurn = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setPhase('transcribing');
    try {
      const uri = await stopRecording();
      if (!uri) throw new Error('No recording was captured. Try again.');
      const text = await transcribeRecording(uri);
      if (!mountedRef.current) return;
      if (!text) {
        busyRef.current = false;
        void listen();
        return;
      }

      setHeard(text);
      setReply('');
      setPhase('thinking');
      const result = await onSubmitRef.current(text);
      if (!mountedRef.current) return;
      if (!result.ok) {
        setPhase('error');
        setErrorKind('turn');
        setError(result.error);
        return;
      }

      await whenOnScreen();
      if (!mountedRef.current) return;
      const spoken = toSpeech(result.reply).slice(0, Speech.maxSpeechInputLength);
      setReply(spoken);
      setPhase('speaking');
      speakAsJarvis(spoken, {
        onDone: () => void listen(),
        onError: () => void listen(),
      });
    } catch (cause) {
      if (!mountedRef.current) return;
      setPhase('error');
      setErrorKind('turn');
      setError(cause instanceof Error ? cause.message : 'Jarvis could not hear that. Try again.');
    } finally {
      busyRef.current = false;
    }
  }, [listen, stopRecording, toSpeech]);

  const interrupt = useCallback(() => {
    void Speech.stop();
    void listen();
  }, [listen]);

  const toggleMute = async () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next) {
      if (phase === 'listening') await stopRecording().catch(() => null);
    } else if (phase === 'listening' || phase === 'error') {
      void listen();
    }
  };

  // choosing Jarvis's voice pauses the conversation so the previews aren't heard as you talking
  const speakingVoice = useSpeakingVoice();
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const resumeAfterPickerRef = useRef(false);
  const openVoicePicker = async () => {
    if (phase === 'speaking') {
      void Speech.stop();
      setPhase('listening');
    }
    resumeAfterPickerRef.current = !mutedRef.current;
    if (!mutedRef.current) await toggleMute();
    setVoicePickerOpen(true);
  };
  const closeVoicePicker = () => {
    setVoicePickerOpen(false);
    if (resumeAfterPickerRef.current && mutedRef.current) void toggleMute();
  };
  const voiceSummary = `${accentName(speakingVoice.accent)} · ${TONES.find((tone) => tone.id === speakingVoice.tone)?.label ?? 'Balanced'}`;

  const handleOrbPress = () => {
    if (muted) void toggleMute();
    else if (phase === 'listening' && voice.isRecording) void finishTurn();
    else if (phase === 'speaking') interrupt();
    else if (phase === 'error') void listen();
  };

  useEffect(() => {
    mountedRef.current = true;
    void listen();
    return () => {
      mountedRef.current = false;
      void Speech.stop();
    };
  }, [listen]);

  // phones: you left the app while Jarvis was thinking or speaking. He stops talking, and doesn't listen when you
  // come back until you unmute (while he listens, the recorder notices by itself: onCutShort)
  useEffect(() => {
    if (Platform.OS === 'web' || phase === 'listening') return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'background') return;
      microphoneOff();
      if (phase !== 'speaking') return;
      void Speech.stop();
      setPhase('listening');
    });
    return () => subscription.remove();
  }, [phase, microphoneOff]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  // Hands-free turn taking: once you have spoken, a short quiet pause sends the turn.
  const listeningLive = phase === 'listening' && voice.isRecording && !muted;
  const hasMeter = voice.metering !== undefined;
  const isQuiet = hasMeter && (voice.metering ?? -160) < SILENCE_DB;
  useEffect(() => {
    if (!listeningLive || !hasMeter) return;
    if (!isQuiet) {
      speechDetectedRef.current = true;
      return;
    }
    if (!speechDetectedRef.current) return;
    const timer = setTimeout(() => void finishTurn(), SILENCE_MS);
    return () => clearTimeout(timer);
  }, [listeningLive, hasMeter, isQuiet, finishTurn]);

  useEffect(() => {
    if (!listeningLive) return;
    const timer = setTimeout(() => void finishTurn(), MAX_VOICE_RECORDING_MS);
    return () => clearTimeout(timer);
  }, [listeningLive, finishTurn]);

  const micLevel = normalizeMicLevel(voice.metering);
  const connecting = phase === 'listening' && !voice.isRecording && !muted;

  // Pip shows the state: idle while listening (his eyes read along as you speak), loading while connecting or
  // thinking, talking while Jarvis answers, crossed eyes when something goes wrong
  useEffect(() => {
    if (connecting || phase === 'transcribing' || phase === 'thinking') pip.setStatus('loading');
    else if (phase === 'speaking') pip.setStatus('speaking');
    else pip.setStatus('idle');
    if (phase === 'error') pip.error();
  }, [connecting, phase, pip]);
  useEffect(() => {
    pip.focus(muted ? 'secret' : phase === 'listening' ? 'email' : 'none');
  }, [muted, phase, pip]);
  useEffect(() => {
    // each burst of speech moves his reading eyes along
    if (!listeningLive || micLevel < 0.35) return;
    spokenRef.current = (spokenRef.current + 1) % 16;
    pip.typed(spokenRef.current);
  }, [listeningLive, micLevel, pip]);

  const label = muted
    ? 'Muted — tap to unmute'
    : phase === 'error'
      ? errorKind === 'mic'
        ? 'Microphone unavailable'
        : 'Connection lost'
      : connecting
        ? 'Connecting…'
        : phase === 'listening'
          ? 'Listening…'
          : phase === 'speaking'
            ? 'Speaking…'
            : 'Thinking…';
  const hint = muted
    ? undefined
    : phase === 'listening' && voice.isRecording
      ? hasMeter
        ? 'Pause to send, or tap Pip'
        : 'Tap Pip when you’re done'
      : phase === 'speaking'
        ? 'Tap Pip to interrupt'
        : undefined;
  const action = muted
    ? 'Unmute microphone'
    : phase === 'listening' && voice.isRecording
      ? 'Send what you said'
      : phase === 'speaking'
        ? 'Interrupt Jarvis'
        : phase === 'error'
          ? 'Try again'
          : undefined;

  // phones and narrow windows: the whole screen; wider windows: a card over the dimmed chat
  const card = width >= 768 && height >= 640;
  const cardHeight = Math.min(640, height - 48);
  const stageHeight = card ? cardHeight : height - insets.top - insets.bottom;
  // Pip's head is 200 units wide: about 170–200 points on screen, smaller on short screens
  const pipScale = Math.max(0.6, Math.min(1, (stageHeight - 420) / 260, (Math.min(width, 480) - 32) / 340));

  const content = (
    <>
      <VoiceTopBar
        title={temporary ? 'Temporary voice chat' : 'Voice'}
        onClose={onClose}
        voiceSummary={voiceSummary}
        onChooseVoice={() => void openVoicePicker()}
      />
      <View style={styles.stage}>
        <VoiceVisual
          pip={pip}
          scale={pipScale}
          level={listeningLive ? micLevel : 0}
          muted={muted}
          reduceMotion={reduceMotion}
          actionLabel={action}
          actionHint={hint}
          onPress={handleOrbPress}
        />
        <VoiceStateLabel
          label={label}
          hint={hint}
          error={phase === 'error' && !muted}
          onRetry={phase === 'error' && !muted ? () => void listen() : undefined}
        />
        <VoiceCaptions
          heard={phase === 'thinking' || phase === 'speaking' || phase === 'error' ? heard : undefined}
          reply={phase === 'speaking' ? reply : undefined}
          error={phase === 'error' ? error : null}
        />
      </View>
      <VoiceControls muted={muted} onToggleMute={() => void toggleMute()} onEnd={onClose} />
      <Text style={[styles.footnote, { color: c.faint }]}>Speech is transcribed by Groq. On iPhone, turn off silent mode to hear Jarvis.</Text>
    </>
  );

  return (
    <View
      role="dialog"
      aria-modal
      aria-label={temporary ? 'Temporary voice chat' : 'Voice mode'}
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        styles.overlay,
        card ? [styles.dimmed, { backgroundColor: c.scrim }] : { backgroundColor: c.page, experimental_backgroundImage: c.glow },
      ]}>
      {card ? (
        // one glass card; the controls inside it draw solid (never glass on glass)
        <MaterialFallback fill={c.card} strength="strong" style={[styles.card, { height: cardHeight, shadowColor: c.shadow }]}>
          {content}
        </MaterialFallback>
      ) : (
        <View style={[styles.full, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <DotGrid />
          {content}
        </View>
      )}
      <VoicePickerSheet visible={voicePickerOpen} onClose={closeVoicePicker} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 120, elevation: 120 },
  dimmed: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: 480,
    maxWidth: '100%',
    borderRadius: 28,
    borderWidth: 1,
    overflow: 'hidden',
    paddingBottom: 12,
    shadowOpacity: 0.18,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 12 },
  },
  full: { flex: 1 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 24 },
  footnote: { fontFamily: FONT.regular, fontSize: 11, lineHeight: 15, textAlign: 'center', paddingHorizontal: 24, paddingBottom: 4 },
});
