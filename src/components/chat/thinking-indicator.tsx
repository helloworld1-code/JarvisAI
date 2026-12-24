import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { FONT, usePipColors, useStableColorScheme } from '@/theme/pip';

/**
 * Shown while Jarvis works on a reply: a tiny LED screen like his face, where two little eyes glance around and
 * blink, what is happening right now (waiting for the model, then thinking), and the model's own reasoning as it
 * streams in.
 */

const COLS = 9;
const ROWS = 5;
const DOT = 3;
const GAP = 2;
const FRAME_SECONDS = 1 / 20;

/** How lit one dot is (0 or 1) at time t: two eyes that glance left and right and blink now and then */
function eyeValue(c: number, r: number, t: number) {
  'worklet';
  const mid = (ROWS - 1) / 2;
  const look = Math.round(Math.sin(t * 1.7) * 1.2);
  const near = Math.abs(c - (2 + look)) <= 1 || Math.abs(c - (6 + look)) <= 1;
  if (t % 2.2 < 0.14) return near && r === mid ? 1 : 0;
  return near && Math.abs(r - mid) <= 1 ? 1 : 0;
}

export function ThinkingIndicator({
  since,
  reduceMotion = false,
  modelLabel,
  thinking = '',
  activity = null,
}: {
  /** when you asked, so the seconds go on if you leave the chat and come back; without it, they count from now */
  since?: number;
  reduceMotion?: boolean;
  /** the model being asked, e.g. "Gemma 4 31B" or "a free model" */
  modelLabel: string;
  /** the model's reasoning so far, streamed in */
  thinking?: string;
  /** what it's doing right now, only while it happens: "Searching the web for …", "Reading who.int" */
  activity?: string | null;
}) {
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
    const started = since ?? Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [since]);

  // the real stage: waiting for the model to start, looking something up, then thinking (with its reasoning below)
  const caption = activity ?? (thinking ? 'Thinking' : `Asking ${modelLabel}`);
  // the latest part of the reasoning, whole words, so the breakdown reads as it is written
  const recent = thinking.length > 320 ? `\u2026${thinking.slice(-320).replace(/^\S*\s/, '')}` : thinking;

  return (
    <View style={styles.wrap}>
      <View accessibilityRole="progressbar" accessibilityLabel={`Jarvis is ${caption.charAt(0).toLowerCase()}${caption.slice(1)}`} style={styles.row}>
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
          <Text numberOfLines={1} style={[styles.caption, { color: c.ink }]}>
            {caption}…
          </Text>
          {seconds >= 2 ? <Text style={[styles.timer, { color: c.faint }]}>{`${seconds}s`}</Text> : null}
        </View>
      </View>
      {recent ? (
        <Text accessibilityLiveRegion="polite" style={[styles.thinking, { color: c.muted, borderLeftColor: c.fieldRim }]}>
          {recent.trim()}
        </Text>
      ) : null}
    </View>
  );
}

function Led({ levels, index }: { levels: SharedValue<number[]>; index: number }) {
  const style = useAnimatedStyle(() => ({ opacity: 0.1 + 0.9 * (levels.get()[index] ?? 0) }));
  return <Animated.View style={[styles.led, style]} />;
}

const styles = StyleSheet.create({
  wrap: { gap: 10, maxWidth: 640 },
  // the reasoning so far, indented under a thin rule (like a finished reply's "Thought for …")
  thinking: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 20, borderLeftWidth: 2, paddingLeft: 12, marginLeft: 2, paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 2 },
  screen: { borderRadius: 9, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 6, paddingVertical: 5, gap: GAP },
  screenRow: { flexDirection: 'row', gap: GAP },
  led: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: '#F3F2EF' },
  copy: { gap: 1, flexShrink: 1 },
  caption: { fontFamily: FONT.medium, fontSize: 14, letterSpacing: -0.1 },
  timer: { fontFamily: FONT.medium, fontSize: 11, fontVariant: ['tabular-nums'] },
});
