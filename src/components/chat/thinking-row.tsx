import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

/** "Thought for 6s" (or "Thought for a moment" under a second) */
export const thoughtLabel = (ms?: number) => {
  const seconds = Math.round((ms ?? 0) / 1000);
  return seconds < 1 ? 'Thought for a moment' : `Thought for ${seconds}s`;
};

/**
 * Above a finished reply: one quiet line, "Thought for 14s ›", that opens what the model thought, indented under a
 * thin rule on its left.
 */
export function ThinkingRow({
  thinking,
  thoughtMs,
  expanded,
  onToggle,
}: {
  thinking: string;
  thoughtMs?: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const label = thoughtLabel(thoughtMs);
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${label}. ${expanded ? 'Hide' : 'Show'} what Jarvis was thinking`}
        onPress={onToggle}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        hitSlop={{ top: 6, bottom: 6 }}
        style={({ pressed }) => [styles.toggle, (hovered || pressed) && { backgroundColor: c.field }, focusVisible && focusRingStyle(c.ink)]}>
        <Text style={[styles.label, { color: hovered ? c.ink : c.muted }]}>{label}</Text>
        <Chevron size={14} color={hovered ? c.ink : c.muted} strokeWidth={1.75} />
      </Pressable>
      {expanded ? (
        <Text selectable style={[styles.thought, { color: c.muted, borderLeftColor: c.fieldRim }]}>
          {thinking}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 6 },
  toggle: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 8,
    marginLeft: -8,
    borderRadius: 8,
  },
  label: { fontFamily: FONT.medium, fontSize: 13 },
  thought: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 20, borderLeftWidth: 2, paddingLeft: 12, marginLeft: 2, paddingVertical: 2 },
});
