import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Speech from 'expo-speech';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassSurface } from '@/components/glass-surface';
import {
  MAX_VOICE_RECORDING_MS,
  MicrophonePermissionError,
  normalizeMicLevel,
  useVoiceRecorder,
} from '@/hooks/use-voice-recorder';
import { transcribeRecording } from '@/lib/jarvis-voice';

export type VoiceTurnResult = { ok: true; reply: string } | { ok: false; error: string };
type VoicePhase = 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error';
type VoiceIcon = 'close' | 'mic' | 'micOff';

type VoiceModeOverlayProps = {
  dark: boolean;
  accent: string;
  colors: { background: string; surface: string; primaryText: string; secondaryText: string };
  reduceMotion: boolean;
  temporary: boolean;
  onSubmit: (text: string) => Promise<VoiceTurnResult>;
  toSpeech: (reply: string) => string;
  onClose: () => void;
  renderIcon: (name: VoiceIcon, color: string, size: number) => ReactNode;
};

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const ORB_SIZE = 168;
// Below this input level the room counts as quiet; after speech, this much quiet sends the turn.
const SILENCE_DB = -38;
const SILENCE_MS = 1400;
const END_RED = '#E5484D';

export function VoiceModeOverlay({
  dark,
  accent,
  colors,
  reduceMotion,
  temporary,
  onSubmit,
  toSpeech,
  onClose,
  renderIcon,
}: VoiceModeOverlayProps) {
  const insets = useSafeAreaInsets();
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

  const level = useMemo(() => new Animated.Value(0), []);
  const breathe = useMemo(() => new Animated.Value(0), []);
  const drift = useMemo(() => new Animated.Value(0), []);
  const spin = useMemo(() => new Animated.Value(0), []);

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
      Speech.speak(spoken, {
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

  // The orb follows your voice while listening and moves on its own while Jarvis speaks.
  const micLevel = normalizeMicLevel(voice.metering);
  useEffect(() => {
    if (!listeningLive) return;
    Animated.timing(level, {
      toValue: reduceMotion ? 0 : micLevel,
      duration: 110,
      easing: Easing.out(Easing.quad),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [listeningLive, micLevel, level, reduceMotion]);

  useEffect(() => {
    if (phase !== 'speaking' || reduceMotion) {
      if (!listeningLive) {
        Animated.timing(level, { toValue: 0, duration: 240, useNativeDriver: USE_NATIVE_DRIVER }).start();
      }
      return;
    }
    const talk = Animated.loop(
      Animated.sequence(
        [0.55, 0.2, 0.7, 0.3, 0.5, 0.15].map((toValue, index) =>
          Animated.timing(level, {
            toValue,
            duration: 160 + (index % 3) * 70,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ),
      ),
    );
    talk.start();
    return () => talk.stop();
  }, [phase, listeningLive, level, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      breathe.setValue(0);
      drift.setValue(0);
      return;
    }
    const breathing = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(breathe, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );
    const drifting = Animated.loop(
      Animated.timing(drift, { toValue: 1, duration: 16000, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
    );
    breathing.start();
    drifting.start();
    return () => {
      breathing.stop();
      drifting.stop();
    };
  }, [breathe, drift, reduceMotion]);

  const busy = phase === 'transcribing' || phase === 'thinking';
  useEffect(() => {
    if (!busy || reduceMotion) {
      spin.setValue(0);
      return;
    }
    const spinning = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
    );
    spinning.start();
    return () => spinning.stop();
  }, [busy, spin, reduceMotion]);

  const orbScale = useMemo(
    () => Animated.add(1, Animated.add(Animated.multiply(level, 0.2), Animated.multiply(breathe, 0.035))),
    [level, breathe],
  );
  const glowScale = useMemo(() => Animated.add(1, Animated.multiply(level, 0.45)), [level]);
  const glowOpacity = level.interpolate({ inputRange: [0, 1], outputRange: [dark ? 0.16 : 0.12, dark ? 0.34 : 0.26] });
  const driftRotate = drift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const counterRotate = drift.interpolate({ inputRange: [0, 1], outputRange: ['360deg', '0deg'] });
  const spinRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  const coreColor = phase === 'error' ? (dark ? '#5D6272' : '#9AA0AE') : accent;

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
    ? null
    : phase === 'speaking'
      ? reply
      : phase === 'thinking' || phase === 'transcribing'
        ? heard
        : heard
          ? null
          : muted
            ? 'Turn your microphone back on to keep talking.'
            : 'Go ahead, I’m listening.';

  const hint = muted
    ? 'Tap the orb to unmute'
    : phase === 'listening'
      ? hasMeter
        ? 'Pause to send, or tap the orb'
        : 'Tap the orb when you’re done'
      : phase === 'speaking'
        ? 'Tap the orb to interrupt'
        : phase === 'error'
          ? 'Tap the orb to try again'
          : ' ';

  const orbLabel = muted
    ? 'Unmute microphone'
    : phase === 'speaking'
      ? 'Interrupt Jarvis'
      : phase === 'error'
        ? 'Try again'
        : 'Send what you said';

  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.overlay, { backgroundColor: colors.background }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[styles.ambientTop, { backgroundColor: accent, opacity: dark ? 0.12 : 0.08 }]} />
        <View style={[styles.ambientBottom, { backgroundColor: accent, opacity: dark ? 0.08 : 0.06 }]} />
      </View>

      <View style={[styles.topBar, { paddingTop: insets.top + 14 }]}>
        <Text style={[styles.wordmark, { color: colors.primaryText }]}>Jarvis</Text>
        {temporary ? (
          <View style={[styles.badge, { backgroundColor: dark ? 'rgba(255,255,255,0.08)' : 'rgba(23,25,35,0.06)' }]}>
            <Text style={[styles.badgeText, { color: colors.secondaryText }]}>Temporary</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.stage}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={orbLabel}
          accessibilityHint={hint.trim() || undefined}
          disabled={busy}
          onPress={handleOrbPress}
          style={styles.orbPressable}>
          <Animated.View
            pointerEvents="none"
            style={[styles.glow, { backgroundColor: coreColor, opacity: glowOpacity, transform: [{ scale: glowScale }] }]}
          />
          {busy ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.spinner, { borderTopColor: accent, transform: [{ rotate: spinRotate }] }]}
            />
          ) : null}
          <Animated.View
            style={[styles.orbGroup, { opacity: muted ? 0.42 : 1, transform: [{ scale: orbScale }] }]}>
            <Animated.View style={[styles.orbLayer, { transform: [{ rotate: driftRotate }] }]}>
              <View style={[styles.blob, styles.blobA, { backgroundColor: coreColor }]} />
              <View style={[styles.blob, styles.blobB, { backgroundColor: dark ? '#FFFFFF' : '#FFFFFF', opacity: dark ? 0.1 : 0.32 }]} />
            </Animated.View>
            <Animated.View style={[styles.orbLayer, { transform: [{ rotate: counterRotate }] }]}>
              <View style={[styles.blob, styles.blobC, { backgroundColor: coreColor }]} />
            </Animated.View>
            <View style={[styles.core, { backgroundColor: coreColor }]}>
              <View style={styles.highlight} />
              <View style={styles.shade} />
            </View>
          </Animated.View>
        </Pressable>

        <View style={styles.captionBlock}>
          <Text accessibilityLiveRegion="polite" style={[styles.status, { color: colors.secondaryText }]}>
            {status}
          </Text>
          {error ? (
            <Text accessibilityRole="alert" style={[styles.caption, { color: dark ? '#FF9C9C' : '#B42318' }]}>{error}</Text>
          ) : caption ? (
            <Text
              numberOfLines={phase === 'speaking' ? 6 : 3}
              style={[
                styles.caption,
                { color: phase === 'speaking' ? colors.primaryText : colors.secondaryText },
                phase !== 'speaking' && heard && styles.quoted,
              ]}>
              {phase !== 'speaking' && heard ? `“${caption}”` : caption}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={[styles.controls, { paddingBottom: Math.max(insets.bottom, 18) + 14 }]}>
        <Text style={[styles.hint, { color: colors.secondaryText }]}>{hint}</Text>
        <View style={styles.controlRow}>
          <GlassSurface
            dark={dark}
            accent={accent}
            fallbackColor={muted ? (dark ? '#2A2D38' : '#E4E7EF') : colors.surface}
            style={styles.controlSurface}
            interactive>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
              accessibilityState={{ selected: muted }}
              onPress={() => void toggleMute()}
              style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}>
              {renderIcon(muted ? 'micOff' : 'mic', muted ? END_RED : colors.primaryText, 24)}
            </Pressable>
          </GlassSurface>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="End voice mode"
            onPress={onClose}
            style={({ pressed }) => [styles.controlButton, styles.endButton, pressed && styles.pressed]}>
            {renderIcon('close', '#FFFFFF', 24)}
          </Pressable>
        </View>
        <Text style={[styles.footnote, { color: colors.secondaryText }]}>
          Speech is transcribed by Groq. On iPhone, turn off silent mode to hear Jarvis.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 120, elevation: 120 },
  ambientTop: { position: 'absolute', top: -140, alignSelf: 'center', width: 420, height: 420, borderRadius: 210 },
  ambientBottom: { position: 'absolute', bottom: -220, left: -120, width: 420, height: 420, borderRadius: 210 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  wordmark: { fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  badgeText: { fontSize: 11, fontWeight: '600' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 34 },
  orbPressable: { width: 280, height: 280, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  spinner: {
    position: 'absolute',
    width: ORB_SIZE + 44,
    height: ORB_SIZE + 44,
    borderRadius: (ORB_SIZE + 44) / 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  orbGroup: { width: ORB_SIZE + 24, height: ORB_SIZE + 24, alignItems: 'center', justifyContent: 'center' },
  orbLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  blob: { position: 'absolute', borderRadius: 999 },
  blobA: { width: ORB_SIZE + 6, height: ORB_SIZE - 4, opacity: 0.45, transform: [{ translateX: -10 }, { translateY: -6 }] },
  blobB: { width: ORB_SIZE - 30, height: ORB_SIZE - 40, transform: [{ translateX: 18 }, { translateY: 14 }] },
  blobC: { width: ORB_SIZE - 6, height: ORB_SIZE + 8, opacity: 0.35, transform: [{ translateX: 12 }, { translateY: -10 }] },
  core: { width: ORB_SIZE, height: ORB_SIZE, borderRadius: ORB_SIZE / 2, overflow: 'hidden' },
  highlight: {
    position: 'absolute',
    top: ORB_SIZE * 0.12,
    left: ORB_SIZE * 0.16,
    width: ORB_SIZE * 0.42,
    height: ORB_SIZE * 0.32,
    borderRadius: ORB_SIZE,
    backgroundColor: '#FFFFFF',
    opacity: 0.2,
  },
  shade: {
    position: 'absolute',
    bottom: -ORB_SIZE * 0.18,
    right: -ORB_SIZE * 0.12,
    width: ORB_SIZE * 0.8,
    height: ORB_SIZE * 0.6,
    borderRadius: ORB_SIZE,
    backgroundColor: '#000000',
    opacity: 0.14,
  },
  captionBlock: { width: '100%', maxWidth: 520, minHeight: 120, alignItems: 'center', gap: 10 },
  status: { fontSize: 13, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' },
  caption: { fontSize: 19, lineHeight: 27, fontWeight: '500', letterSpacing: -0.3, textAlign: 'center' },
  quoted: { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  controls: { alignItems: 'center', paddingHorizontal: 24, gap: 16 },
  hint: { fontSize: 13, lineHeight: 18 },
  controlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 },
  controlSurface: { borderRadius: 34 },
  controlButton: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  endButton: { backgroundColor: END_RED },
  footnote: { fontSize: 11, lineHeight: 15, textAlign: 'center', opacity: 0.8 },
  pressed: { opacity: 0.72 },
});
