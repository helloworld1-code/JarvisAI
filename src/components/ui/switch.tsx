import { Check } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { usePipColors } from '@/theme/pip';

import { focusRingStyle, useFocusRing, useWebTitle } from './focus-ring';

export type SwitchSize = 'sm' | 'md' | 'lg';

// sm in menus, md (the default) in Settings and panels, lg in phone settings; the knob sits 2 points inside the track
const SIZES = {
  sm: { width: 28, height: 16, knob: 12 },
  md: { width: 36, height: 20, knob: 16 },
  lg: { width: 44, height: 24, knob: 20 },
} as const;
const INSET = 2;
const SLIDE = { duration: 150, easing: Easing.out(Easing.cubic) };

export type SwitchProps = {
  value: boolean;
  /**
   * called with the new value. If it returns a promise (saving to the server), the switch moves at once, shows a
   * spinner in its knob until the promise settles, and slides back if it fails.
   */
  onValueChange: (next: boolean) => void | Promise<unknown>;
  /** what the switch turns on or off (read by screen readers); not needed inside a SwitchRow, which labels it */
  accessibilityLabel?: string;
  size?: SwitchSize;
  disabled?: boolean;
  /** why it can't be changed, shown as the tooltip on the web and read after the label */
  disabledReason?: string;
  /** waiting for something outside the switch (also shown while a returned promise is pending) */
  loading?: boolean;
  /** SwitchRow presses the switch itself, so the switch only draws */
  decorative?: boolean;
  /** a row's hover, passed down so the track darkens with it */
  hovered?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** Jarvis's on/off switch: role "switch" with aria-checked, Space or Enter to toggle, the knob slides in 150 ms */
export function Switch({
  value,
  onValueChange,
  accessibilityLabel,
  size = 'md',
  disabled = false,
  disabledReason,
  loading = false,
  decorative = false,
  hovered: rowHovered = false,
  testID,
  style,
}: SwitchProps) {
  const c = usePipColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const reduceMotion = useReducedMotion();
  const metrics = SIZES[size];
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [selfHovered, setSelfHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(ref, disabled ? disabledReason : undefined);

  const on = optimistic ?? value;
  const busy = loading || optimistic !== null;
  const inactive = disabled || busy;
  const hovered = (rowHovered || selfHovered) && !inactive;

  const toggle = () => {
    if (inactive) return;
    const next = !value;
    const result = onValueChange(next);
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      setOptimistic(next);
      // settled: the parent's value is the truth again (unchanged if saving failed, so the knob slides back)
      (result as Promise<unknown>).then(
        () => setOptimistic(null),
        () => setOptimistic(null),
      );
    }
  };

  // 0 = off, 1 = on; 0..1 while sliding. pressed widens the knob by 15%.
  const progress = useSharedValue(on ? 1 : 0);
  const press = useSharedValue(0);
  useEffect(() => {
    progress.set(reduceMotion ? (on ? 1 : 0) : withTiming(on ? 1 : 0, SLIDE));
  }, [on, reduceMotion, progress]);

  const offTrack = hovered ? c.fieldRim : c.field;
  const onTrack = hovered ? c.buttonPressed : c.button;
  const offKnob = c.muted;
  const onKnob = c.buttonText;
  const travel = metrics.width - INSET * 2 - metrics.knob;
  const knob = metrics.knob;

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.get(), [0, 1], [offTrack, onTrack]),
  }));
  const knobStyle = useAnimatedStyle(() => {
    const width = knob * (1 + 0.15 * press.get());
    return {
      width,
      backgroundColor: interpolateColor(progress.get(), [0, 1], [offKnob, onKnob]),
      transform: [{ translateX: progress.get() * (travel - (width - knob)) }],
    };
  });

  const setPressed = (down: boolean) => {
    if (inactive) return;
    press.set(reduceMotion ? (down ? 1 : 0) : withTiming(down ? 1 : 0, { duration: 100 }));
  };

  const track = (
    <Animated.View
      style={[styles.track, { width: metrics.width, height: metrics.height, borderRadius: metrics.height / 2, borderColor: c.fieldRim }, trackStyle]}>
      <Animated.View style={[styles.knob, { height: knob, borderRadius: knob / 2, shadowColor: c.shadow }, knobStyle]}>
        {busy ? (
          <ActivityIndicator size="small" color={on ? c.button : c.field} style={{ transform: [{ scale: knob / 24 }] }} />
        ) : on && size !== 'sm' ? (
          <Check size={knob - 6} color={c.button} strokeWidth={2.5} />
        ) : null}
      </Animated.View>
    </Animated.View>
  );

  if (decorative) {
    return (
      <View testID={testID} style={[disabled && styles.disabled, style]} importantForAccessibility="no-hide-descendants" aria-hidden>
        {track}
      </View>
    );
  }

  // the tap area: at least 32 points on a computer, 44 on a phone
  const minTarget = Platform.OS === 'web' ? 32 : 44;
  const slopY = Math.max(0, (minTarget - metrics.height) / 2);
  const slopX = Math.max(0, (minTarget - metrics.width) / 2);
  // web: Space toggles a switch (React Native for Web only presses buttons with Space)
  const webKeys =
    Platform.OS === 'web'
      ? ({
          onKeyDown: (event: { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void }) => {
            const key = event.key ?? event.nativeEvent?.key;
            if (key === ' ' || key === 'Spacebar') {
              event.preventDefault?.();
              toggle();
            }
          },
        } as object)
      : {};

  return (
    <Pressable
      ref={ref}
      testID={testID}
      role="switch"
      aria-checked={on}
      aria-label={disabled && disabledReason && accessibilityLabel ? `${accessibilityLabel}, ${disabledReason}` : accessibilityLabel}
      aria-disabled={disabled || undefined}
      aria-busy={busy || undefined}
      disabled={inactive}
      onPress={toggle}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onHoverIn={() => setSelfHovered(true)}
      onHoverOut={() => setSelfHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      hitSlop={{ top: slopY, bottom: slopY, left: slopX, right: slopX }}
      style={[styles.pressable, { borderRadius: metrics.height / 2 }, disabled && styles.disabled, focusVisible && focusRingStyle(c.ink), style]}
      {...webKeys}>
      {track}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: { alignSelf: 'flex-start' },
  track: { justifyContent: 'center', paddingHorizontal: INSET - 1, borderWidth: 1 },
  knob: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.18,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  disabled: { opacity: 0.45 },
});
