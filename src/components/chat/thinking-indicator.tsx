import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { FONT, usePipColors, useStableColorScheme } from '@/theme/pip';

/**
 * Shown while Jarvis works on a reply: a tiny LED screen like his face, where two little eyes glance around and
 * blink, with a caption that changes the longer it takes.
 */

const COLS = 9;
const ROWS = 5;
const DOT = 3;
const GAP = 2;
const FRAME_SECONDS = 1 / 20;

const CAPTIONS: [number, string][] = [
  [0, 'Thinking'],
  [3, 'Reading your message'],
  [7, 'Working it out'],
  [13, 'Writing the answer'],
  [24, 'Almost there'],
  [40, 'Still on it'],
];

/** How lit one dot is (0 or 1) at time t: two eyes that glance left and right and blink now and then */
function eyeValue(c: number, r: number, t: number) {
  'worklet';
  const mid = (ROWS - 1) / 2;
  const look = Math.round(Math.sin(t * 1.7) * 1.2);
  const near = Math.abs(c - (2 + look)) <= 1 || Math.abs(c - (6 + look)) <= 1;
  if (t % 2.2 < 0.14) return near && r === mid ? 1 : 0;
  return near && Math.abs(r - mid) <= 1 ? 1 : 0;
}

export function ThinkingIndicator({ reduceMotion = false }: { reduceMotion?: boolean }) {
  const c = usePipColors();
  const dark = useStableColorScheme() === 'dark';
  const levels = useSharedValue<number[]>(new Array(COLS * ROWS).fill(0));
  const last = useSharedValue(-1);
  const [seconds, setSeconds] = useState(0);

  const tick = useFrameCallback((frame) => {
    'worklet';
    const t = frame.timestamp / 1000;
    if (t - last.get() < FRAME_SECONDS) return;
    last.set(t);
    const values: number[] = [];
    for (let r = 0; r < ROWS; r += 1) {
      for (let col = 0; col < COLS; col += 1) values.push(eyeValue(col, r, t));
    }
    levels.set(values);
  }, false);

  useEffect(() => {
    if (reduceMotion) {
      // a still pair of eyes
      const still: number[] = [];
      for (let r = 0; r < ROWS; r += 1) for (let col = 0; col < COLS; col += 1) still.push(eyeValue(col, r, 0.5));
      levels.set(still);
    }
    tick.setActive(!reduceMotion);
    return () => tick.setActive(false);
  }, [levels, reduceMotion, tick]);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  const caption = CAPTIONS.reduce((chosen, [after, text]) => (seconds >= after ? text : chosen), CAPTIONS[0][1]);

  return (
    <View accessibilityRole="progressbar" accessibilityLabel={`Jarvis is ${caption.toLowerCase()}`} style={styles.row}>
      <View style={[styles.screen, { backgroundColor: dark ? '#050506' : '#161616', borderColor: c.rim }]}>
        {Array.from({ length: ROWS }, (_, r) => (
          <View key={r} style={styles.screenRow}>
            {Array.from({ length: COLS }, (_, col) => (
              <Led key={col} levels={levels} index={r * COLS + col} />
            ))}
          </View>
        ))}
      </View>
      <View style={styles.copy}>
        <Text style={[styles.caption, { color: c.ink }]}>{caption}…</Text>
        {seconds >= 5 ? <Text style={[styles.timer, { color: c.faint }]}>{`${seconds}s`}</Text> : null}
      </View>
    </View>
  );
}

function Led({ levels, index }: { levels: SharedValue<number[]>; index: number }) {
  const style = useAnimatedStyle(() => ({ opacity: 0.1 + 0.9 * (levels.get()[index] ?? 0) }));
  return <Animated.View style={[styles.led, style]} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 2 },
  screen: { borderRadius: 9, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 5, gap: GAP },
  screenRow: { flexDirection: 'row', gap: GAP },
  led: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: '#F3F2EF' },
  copy: { gap: 1 },
  caption: { fontFamily: FONT.medium, fontSize: 14, letterSpacing: -0.1 },
  timer: { fontFamily: FONT.mono, fontSize: 11 },
});
