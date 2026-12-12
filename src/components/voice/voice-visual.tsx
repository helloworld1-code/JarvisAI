import { MicOff } from 'lucide-react-native';
import { Suspense, lazy, useEffect } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { BOX } from '@/components/pip/geometry';
import type { PipController } from '@/components/pip/use-pip';
import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { skiaReady } from '@/lib/skia-ready';
import { usePipColors } from '@/theme/pip';

// Pip's drawing needs Skia, so it loads lazily and only on a device or in the browser, never during server rendering
const loadPip = () => skiaReady().then(() => import('@/components/pip/pip-figure'));
const PipBody = lazy(() => loadPip().then((m) => ({ default: m.PipBody })));
const canDrawPip = Platform.OS !== 'web' || typeof window !== 'undefined';

type VoiceVisualProps = {
  pip: PipController;
  /** Pip's drawing scale (his head is 200 units wide) */
  scale: number;
  /** microphone level 0 … 1 while listening, else 0: Pip grows a little with your voice */
  level: number;
  muted: boolean;
  reduceMotion: boolean;
  /** what tapping Pip does right now (send, interrupt, unmute, retry), or undefined when it does nothing */
  actionLabel?: string;
  actionHint?: string;
  onPress: () => void;
};

/**
 * Voice mode's centrepiece: Pip, large, showing what is happening (his face follows the state; see VoiceModeOverlay).
 * He is also the main tap target: tap him to send what you said, interrupt Jarvis, unmute or retry.
 */
export function VoiceVisual({ pip, scale, level, muted, reduceMotion, actionLabel, actionHint, onPress }: VoiceVisualProps) {
  const c = usePipColors();
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const grow = useSharedValue(1);

  useEffect(() => {
    grow.set(withTiming(reduceMotion ? 1 : 1 + Math.min(1, Math.max(0, level)) * 0.08, { duration: 140 }));
  }, [grow, level, reduceMotion]);
  const growStyle = useAnimatedStyle(() => ({ transform: [{ scale: grow.get() }] }));

  // the canvas reaches past Pip's head (antenna, jumps); the badge sits on the head's lower right corner
  const width = BOX.w * scale;
  const height = BOX.h * scale;

  return (
    <Pressable
      role="button"
      aria-label={actionLabel ?? 'Jarvis'}
      aria-disabled={!actionLabel || undefined}
      accessibilityHint={actionHint}
      disabled={!actionLabel}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.target,
        {
          width,
          height,
          borderRadius: Math.min(width, height) / 2,
          // the canvas leaves room for his antenna swinging and jumps: let the label sit closer
          marginTop: -40 * scale,
          marginBottom: -16 * scale,
          marginHorizontal: -40 * scale,
        },
        pressed && styles.pressed,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Animated.View pointerEvents="none" style={[{ width, height }, muted && styles.dim, growStyle]}>
        {canDrawPip ? (
          <Suspense fallback={null}>
            <PipBody pip={pip} scale={scale} />
          </Suspense>
        ) : null}
      </Animated.View>
      {muted ? (
        <View pointerEvents="none" style={[styles.badge, { backgroundColor: c.card, borderColor: c.rim, bottom: 20 * scale, right: 60 * scale }]}>
          <MicOff size={18} color={c.ink} strokeWidth={1.75} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.85 },
  dim: { opacity: 0.45 },
  badge: { position: 'absolute', width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
