import { ChevronDown } from 'lucide-react-native';
import { useState, type ComponentRef, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing, useWebTitle } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * A quiet button in the message box's toolbar that opens a menu: the model ("Auto ⌄") or Jarvis Code's mode
 * ("Manual ⌄"). 32 points tall on a computer, with a 44-point tap area on phones.
 */
export function ComposerChip({
  label,
  accessibilityLabel,
  tooltip,
  expanded,
  onPress,
  chipRef,
  disabled = false,
}: {
  label: string;
  accessibilityLabel: string;
  tooltip?: string;
  expanded: boolean;
  onPress: () => void;
  chipRef: RefObject<ComponentRef<typeof View> | null>;
  disabled?: boolean;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(chipRef, tooltip);
  return (
    <Pressable
      ref={chipRef}
      role="button"
      aria-label={accessibilityLabel}
      aria-haspopup="menu"
      aria-expanded={expanded}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      hitSlop={Platform.OS === 'web' ? undefined : { top: 6, bottom: 6 }}
      style={({ pressed }) => [
        styles.chip,
        (hovered || pressed || expanded) && !disabled && { backgroundColor: c.field },
        disabled && styles.disabled,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Text numberOfLines={1} style={[styles.label, { color: c.ink }]}>
        {label}
      </Text>
      <ChevronDown size={14} color={c.muted} strokeWidth={1.75} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 32,
    maxWidth: 200,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 8,
    borderRadius: 8,
  },
  label: { flexShrink: 1, fontFamily: FONT.medium, fontSize: 13 },
  disabled: { opacity: 0.45 },
});
