import { X } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import type { Command } from '@/lib/commands';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * A command that waits for text ("/rename", "/plan"), kept as a chip at the start of the message box while you type
 * what goes with it. ✕ (or Backspace in an empty box) takes it away and leaves an ordinary message.
 */
export function CommandChip({ command, onRemove }: { command: Command; onRemove: () => void }) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <View style={[styles.chip, { backgroundColor: c.field }]}>
      <Text numberOfLines={1} style={[styles.label, { color: c.ink }]}>
        /{command.name}
      </Text>
      <Pressable
        role="button"
        aria-label={`Remove /${command.name}`}
        onPress={onRemove}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        hitSlop={Platform.OS === 'web' ? 4 : 12}
        style={[styles.remove, focusVisible && focusRingStyle(c.ink)]}>
        <X size={14} color={hovered ? c.ink : c.muted} strokeWidth={1.75} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 2,
    height: 28,
    marginTop: 2,
    marginRight: 2,
    paddingLeft: 10,
    paddingRight: 4,
    borderRadius: 14,
    borderCurve: 'continuous',
  },
  label: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 20 },
  remove: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
