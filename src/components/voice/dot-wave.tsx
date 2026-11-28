import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

/**
 * A waveform drawn in whole round dots (the Voice-to-Text "dots" style): columns of dots that light up from the
 * middle row outwards. While listening it follows the microphone level (newest column on the right); while Jarvis
 * speaks it moves on its own.
 */
type DotWaveProps = {
  /** microphone level, 0 … 1 (used while `mode` is "listen") */
  level: number;
  mode: 'listen' | 'speak' | 'rest';
  color: string;
  columns?: number;
  rows?: number;
  dot?: number;
  gap?: number;
};

export function DotWave({ level, mode, color, columns = 18, rows = 5, dot = 5.5, gap = 3.5 }: DotWaveProps) {
  const history = useSharedValue<number[]>(new Array(columns).fill(0));
  const clock = useSharedValue(0);

  // listening: each new microphone reading slides in from the right
  useEffect(() => {
    if (mode !== 'listen') return;
    history.set([...history.get().slice(1), level]);
  }, [history, level, mode]);

  // speaking: a lively, made-up voice; resting: all columns settle to the middle row
  const speaking = useFrameCallback((frame) => {
    'worklet';
    const t = frame.timestamp / 1000;
    if (t - clock.get() < 0.11) return;
    clock.set(t);
    const v = 0.25 + 0.55 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 2.1 + 1)) + Math.random() * 0.2;
    history.set([...history.get().slice(1), v]);
  }, false);
  useEffect(() => {
    speaking.setActive(mode === 'speak');
    if (mode === 'rest') history.set(new Array(columns).fill(0));
  }, [columns, history, mode, speaking]);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.wave, { gap, height: rows * dot + (rows - 1) * gap }]}>
      {Array.from({ length: columns }, (_, column) => (
        <View key={column} style={[styles.column, { gap }]}>
          {Array.from({ length: rows }, (_, row) => (
            <Dot key={row} history={history} column={column} row={row} rows={rows} size={dot} color={color} />
          ))}
        </View>
      ))}
    </View>
  );
}

function Dot({
  history,
  column,
  row,
  rows,
  size,
  color,
}: {
  history: SharedValue<number[]>;
  column: number;
  row: number;
  rows: number;
  size: number;
  color: string;
}) {
  const fromMiddle = Math.abs(row - (rows - 1) / 2);
  const style = useAnimatedStyle(() => {
    const value = history.get()[column] ?? 0;
    // the middle row is always on; outer rows light as the level rises
    const lit = fromMiddle === 0 || value * ((rows - 1) / 2 + 0.6) >= fromMiddle;
    return { opacity: lit ? 1 : 0.14 };
  });
  return <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  column: { alignItems: 'center' },
});
