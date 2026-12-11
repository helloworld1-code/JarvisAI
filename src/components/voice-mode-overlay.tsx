import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Speech from 'expo-speech';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { DotGrid } from '@/components/dot-grid';
import { PipPeekCard } from '@/components/auth/auth-ui';
import { usePip } from '@/components/pip/use-pip';
import { DotWave } from '@/components/voice/dot-wave';
import { VoicePickerSheet } from '@/components/voice/voice-picker-sheet';
import {
  MAX_VOICE_RECORDING_MS,
  MicrophonePermissionError,
  normalizeMicLevel,
  useVoiceRecorder,
} from '@/hooks/use-voice-recorder';
import { transcribeRecording } from '@/lib/jarvis-voice';
import { TONES, accentName, speakAsJarvis, useSpeakingVoice } from '@/lib/speaking-voice';
import { FONT, usePipColors } from '@/theme/pip';

export type VoiceTurnResult = { ok: true; reply: string } | { ok: false; error: string };
type VoicePhase = 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error';
type VoiceIcon = 'close' | 'mic' | 'micOff';

type VoiceModeOverlayProps = {
  reduceMotion: boolean;
  temporary: boolean;
  onSubmit: (text: string) => Promise<VoiceTurnResult>;
  toSpeech: (reply: string) => string;
  onClose: () => void;
  renderIcon: (name: VoiceIcon, color: string, size: number) => ReactNode;
};

// Below this input level the room counts as quiet; after speech, this much quiet sends the turn.
const SILENCE_DB = -38;
const SILENCE_MS = 1400;
const END_RED = '#E5484D';

/**
 * Hands-free voice chat with Pip: he peeks over a caption card, reads along while you speak (a dot waveform follows
 * your voice), spins while Jarvis thinks, and talks with happy eyes while the reply is read aloud. A pause sends your
 * turn; tap the card to send now, interrupt, or retry.
 */
export function VoiceModeOverlay({ reduceMotion, temporary, onSubmit, toSpeech, onClose, renderIcon }: VoiceModeOverlayProps) {
  const insets = useSafeAreaInsets();
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const { width } = useWindowDimensions();
  const pip = usePip();
  const voice = useVoiceRecorder();
  const { start: startRecording, stop: stopRecording } = voice;
  const [phase, setPhase] = useState<VoicePhase>('listening');
  const [muted, setMuted] = useState(false);
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const mutedRef = useRef(false);
  const busyRef = useRef(false);
  const speechDetectedRef = useRef(false);
  const onSubmitRef = useRef(onSubmit);
  const spokenRef = useRef(0);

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
      setError(
        cause instanceof MicrophonePermissionError || cause instanceof Error
          ? cause.message
          : 'Jarvis could not start listening.',
      );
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
        setError(result.error);
        return;
      }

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

  // Pip follows the conversation: reading while you speak, spinning while Jarvis thinks, talking while it answers
  useEffect(() => {
    if (phase === 'transcribing' || phase === 'thinking') pip.setStatus('loading');
    else if (phase === 'speaking') pip.setStatus('speaking');
    else pip.setStatus('idle');
    if (phase === 'error') pip.error();
  }, [phase, pip]);
  useEffect(() => {
    pip.focus(muted ? 'secret' : phase === 'listening' ? 'email' : 'none');
  }, [muted, phase, pip]);
  useEffect(() => {
    // each burst of speech moves his reading eyes along
    if (!listeningLive || micLevel < 0.35) return;
    spokenRef.current = (spokenRef.current + 1) % 16;
    pip.typed(spokenRef.current);
  }, [listeningLive, micLevel, pip]);

  const busy = phase === 'transcribing' || phase === 'thinking';
  const status = muted
    ? 'Microphone off'
    : phase === 'listening'
      ? voice.isRecording
        ? 'Listening'
        : 'Getting ready'
      : phase === 'transcribing'
        ? 'Catching that'
        : phase === 'thinking'
          ? 'Thinking'
          : phase === 'speaking'
            ? 'Speaking'
            : 'Paused';
  const caption = error
    ? error
    : phase === 'speaking'
      ? reply
      : heard && phase !== 'listening'
        ? `\u201c${heard}\u201d`
        : muted
          ? 'Turn your microphone back on to keep talking.'
          : 'Go ahead, I\u2019m listening.';
  const hint = muted
    ? 'Tap the card to unmute'
    : phase === 'listening'
      ? voice.metering !== undefined
        ? 'Pause to send, or tap the card'
        : 'Tap the card when you\u2019re done'
      : phase === 'speaking'
        ? 'Tap the card to interrupt'
        : phase === 'error'
          ? 'Tap the card to try again'
          : ' ';
  const cardLabel = muted ? 'Unmute microphone' : phase === 'speaking' ? 'Interrupt Jarvis' : phase === 'error' ? 'Try again' : 'Send what you said';
  const waveMode = reduceMotion ? 'rest' : listeningLive ? 'listen' : phase === 'speaking' ? 'speak' : 'rest';

  return (
    <View
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: c.page, experimental_backgroundImage: c.glow }]}>
      <DotGrid />
      <View style={[styles.topBar, { paddingTop: insets.top + 14 }]}>
        <Text style={[styles.wordmark, { color: c.ink }]}>{temporary ? 'Temporary voice chat' : 'Voice mode'}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Jarvis's voice: ${voiceSummary}. Change voice`}
          onPress={() => void openVoicePicker()}
          style={({ pressed }) => [styles.voiceButton, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark), pressed && (glass === 'none' ? styles.pressed : glassPressed)]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text style={[styles.voiceButtonLabel, { color: c.ink }]}>Voice</Text>
          <Text numberOfLines={1} style={[styles.voiceButtonDetail, { color: c.muted }]}>{voiceSummary}</Text>
        </Pressable>
      </View>
      <VoicePickerSheet visible={voicePickerOpen} onClose={closeVoicePicker} />

      <View style={styles.stage}>
        <PipPeekCard pip={pip} width={Math.min(width - 32, 520)} cardStyle={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={cardLabel}
            accessibilityHint={hint.trim() || undefined}
            disabled={busy}
            onPress={handleOrbPress}
            style={({ pressed }) => [styles.cardInner, pressed && styles.pressed]}>
            <Text accessibilityLiveRegion="polite" style={[styles.status, { color: error ? c.error : c.muted }]}>
              {status}
            </Text>
            <Text
              numberOfLines={phase === 'speaking' ? 6 : 4}
              style={[styles.caption, { color: error ? c.error : phase === 'speaking' ? c.ink : c.muted }]}>
              {caption}
            </Text>
            <View style={styles.wave}>
              <DotWave level={micLevel} mode={waveMode} color={muted || error ? c.faint : c.ink} />
            </View>
          </Pressable>
        </PipPeekCard>
      </View>

      <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 18) + 14 }]}>
        <Text style={[styles.hint, { color: c.muted }]}>{hint}</Text>
        <View style={styles.controlRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
            accessibilityState={{ selected: muted }}
            onPress={() => void toggleMute()}
            style={({ pressed }) => [
              styles.controlButton,
              { backgroundColor: muted ? c.ink : c.card, borderColor: c.rim },
              pressed && styles.pressed,
            ]}>
            {renderIcon(muted ? 'micOff' : 'mic', muted ? c.buttonText : c.ink, 24)}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="End voice mode"
            onPress={onClose}
            style={({ pressed }) => [styles.controlButton, styles.endButton, pressed && styles.pressed]}>
            {renderIcon('close', '#FFFFFF', 24)}
          </Pressable>
        </View>
        <Text style={[styles.footnote, { color: c.faint }]}>
          Speech is transcribed by Groq. On iPhone, turn off silent mode to hear Jarvis.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 120, elevation: 120 },
  topBar: { alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  voiceButton: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, maxWidth: '100%' },
  voiceButtonLabel: { fontFamily: FONT.medium, fontSize: 13 },
  voiceButtonDetail: { fontFamily: FONT.regular, fontSize: 13, flexShrink: 1 },
  wordmark: { fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  card: { padding: 0 },
  cardInner: { padding: 26, gap: 12, minHeight: 230 },
  status: { fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  caption: { fontFamily: FONT.medium, fontSize: 22, lineHeight: 29, letterSpacing: -0.4 },
  wave: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingTop: 12 },
  controls: { alignItems: 'center', paddingHorizontal: 24, gap: 16 },
  hint: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  controlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 },
  controlButton: { width: 68, height: 68, borderRadius: 34, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  endButton: { backgroundColor: END_RED },
  footnote: { fontFamily: FONT.regular, fontSize: 11, lineHeight: 15, textAlign: 'center' },
  pressed: { opacity: 0.72 },
});
