import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { DOTS, DOTS_PARTS } from './pip-loader-shape';

type Props = { color: ColorValue; style?: StyleProp<ViewStyle>; accessibilityLabel?: string };

// a Reanimated CSS animation, on the UI thread
const WAVE = { from: { opacity: DOTS.dim }, '30%': { opacity: 1 }, '60%': { opacity: DOTS.dim }, to: { opacity: DOTS.dim } };

/**
 * Three of Pip's LED dots, brightening one after another: the small loading sign in buttons and small spaces, in place
 * of a spinning circle (loading-dots.web.tsx is the web version).
 */
export function LoadingDots({ color, style, accessibilityLabel = 'Loading' }: Props) {
  return (
    <Animated.View accessibilityRole="progressbar" accessibilityLabel={accessibilityLabel} style={[DOTS_PARTS.row, style]}>
      {[0, 1, 2].map((index) => (
        <Animated.View
          key={index}
          style={[
            DOTS_PARTS.dot,
            {
              backgroundColor: color,
              animationName: WAVE,
              animationDuration: DOTS.waveMs,
              animationDelay: index * DOTS.stepMs,
              animationTimingFunction: 'ease-in-out',
              animationIterationCount: 'infinite',
            },
          ]}
        />
      ))}
    </Animated.View>
  );
}
