import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

import { focusRingStyle, useFocusRing } from './focus-ring';

export type Segment<T extends string> = { id: T; label: string };

export type SegmentedControlProps<T extends string> = {
  /** what is being chosen (read by screen readers) */
  label: string;
  value: T;
  choices: Segment<T>[];
  onChange: (id: T) => void;
  /** fills its container's width, each choice an equal share (phone rows); otherwise it hugs its labels */
  stretch?: boolean;
};

/** One choice of a few, side by side in a pill: the chosen one is filled with the theme's ink */
export function SegmentedControl<T extends string>({ label, value, choices, onChange, stretch = false }: SegmentedControlProps<T>) {
  const c = usePipColors();
  return (
    <View
      role="radiogroup"
      aria-label={label}
      style={[styles.track, { backgroundColor: c.field, borderColor: c.fieldRim }, stretch && styles.stretch]}>
      {choices.map((choice) => (
        <SegmentButton key={choice.id} label={choice.label} selected={value === choice.id} stretch={stretch} onPress={() => onChange(choice.id)} />
      ))}
    </View>
  );
}

function SegmentButton({ label, selected, stretch, onPress }: { label: string; selected: boolean; stretch: boolean; onPress: () => void }) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      aria-label={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      // phones: a 44-point tap area around the 36-point segment
      hitSlop={Platform.OS === 'web' ? undefined : { top: 4, bottom: 4 }}
      style={({ pressed }) => [
        styles.segment,
        stretch && styles.segmentStretch,
        selected ? { backgroundColor: c.ink } : (hovered || pressed) && { backgroundColor: c.rim },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Text numberOfLines={1} style={[styles.label, { color: selected ? c.buttonText : c.muted }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', alignSelf: 'flex-start', borderWidth: 1, borderRadius: 18, padding: 3, gap: 2 },
  stretch: { alignSelf: 'stretch' },
  segment: {
    minHeight: Platform.OS === 'web' ? 28 : 36,
    borderRadius: 15,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentStretch: { flex: 1, paddingHorizontal: 8 },
  label: { fontFamily: FONT.medium, fontSize: 13 },
});
