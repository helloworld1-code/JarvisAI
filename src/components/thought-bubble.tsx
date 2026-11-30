import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { usePipColors } from '@/theme/pip';

// a cloud drawn in a 100 × 70 box: puffy on top, flatter underneath
const CLOUD =
  'M27 61 C14 61 5 53 7 43 C1 36 6 24 17 23 C18 12 30 6 41 11 C47 2 63 2 69 11 C80 7 92 15 90 27 C98 31 99 44 91 50 C90 59 80 64 71 61 C65 67 55 67 49 61 C43 67 33 67 27 61 Z';

/**
 * Jarvis's thought bubble: a cloud with something inside, three shrinking dots trailing down toward his head, and a slow
 * float (still when Reduce Motion is on). Pressable when given onPress.
 */
export function ThoughtBubble({
  children,
  onPress,
  accessibilityLabel,
  reduceMotion = false,
}: {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel: string;
  reduceMotion?: boolean;
}) {
  const c = usePipColors();
  // the float's position, made once
  const [float] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float, reduceMotion]);

  const lift = float.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.wrap, pressed && { transform: [{ scale: 0.94 }] }]}>
      <Animated.View style={[styles.cloud, { transform: [{ translateY: lift }] }]}>
        <Svg width={84} height={60} viewBox="0 0 100 70">
          <Path d={CLOUD} fill={c.card} stroke={c.rim} strokeWidth={1.6} />
        </Svg>
        <View style={styles.inside} pointerEvents="none">
          {children}
        </View>
      </Animated.View>
      {/* the dots trail down and to the right, toward Jarvis's head */}
      <Svg width={34} height={26} viewBox="0 0 34 26" style={styles.trail}>
        <Circle cx={7} cy={6} r={5} fill={c.card} stroke={c.rim} strokeWidth={1.2} />
        <Circle cx={19} cy={15} r={3.4} fill={c.card} stroke={c.rim} strokeWidth={1.1} />
        <Circle cx={28} cy={22} r={2.2} fill={c.card} stroke={c.rim} strokeWidth={1} />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 112, height: 86 },
  // exactly the cloud's size, so what's inside is centred on the cloud
  cloud: { width: 84, height: 60 },
  inside: { position: 'absolute', left: 2, right: 0, top: 2, bottom: 4, alignItems: 'center', justifyContent: 'center' },
  trail: { position: 'absolute', left: 70, top: 56 },
});
