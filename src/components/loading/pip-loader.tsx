import { View } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';

import { APPEAR_CURVE, APPEAR_MS, DIM, FADE_CURVE, GLOW_LOW, GLOW_MS, PARTS, RING_DOTS, STEP_MS, TURN_MS } from './pip-loader-shape';

// Reanimated CSS animations: they run on the UI thread, so Pip keeps moving while the app is busy loading
const APPEAR = { from: { opacity: 0 }, to: { opacity: 1 } };
const GLOW = { from: { opacity: 1 }, '50%': { opacity: GLOW_LOW }, to: { opacity: 1 } };
const CHASE = { from: { opacity: 1 }, to: { opacity: DIM } };

/**
 * Pip with loading eyes, on phones (pip-loader.web.tsx is the web version, animated by the page's own CSS so it moves
 * before the scripts load). The bright dot goes clockwise round each eye; the antenna ball glows softly.
 */
export function PipLoader() {
  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={[
        PARTS.box,
        {
          animationName: APPEAR,
          animationDuration: APPEAR_MS,
          animationTimingFunction: cubicBezier(...APPEAR_CURVE),
          animationFillMode: 'both',
        },
      ]}>
      <View style={PARTS.stem} />
      <Animated.View
        style={[
          PARTS.ball,
          { animationName: GLOW, animationDuration: GLOW_MS, animationTimingFunction: 'ease-in-out', animationIterationCount: 'infinite' },
        ]}
      />
      <View style={PARTS.leftEar} />
      <View style={PARTS.rightEar} />
      <View style={PARTS.head}>
        <View style={PARTS.screen}>
          {RING_DOTS.map((dot) => (
            <Animated.View
              key={dot.key}
              style={[
                PARTS.dot,
                {
                  left: dot.left,
                  top: dot.top,
                  // full brightness when its turn comes, then fading over one trip round the ring
                  animationName: CHASE,
                  animationDuration: TURN_MS,
                  animationDelay: dot.step * STEP_MS,
                  animationTimingFunction: cubicBezier(...FADE_CURVE),
                  animationIterationCount: 'infinite',
                },
              ]}
            />
          ))}
        </View>
      </View>
    </Animated.View>
  );
}
