import type { LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

import { useCanHover, useRowHeight } from './sidebar-metrics';

type Props = {
  label: string;
  icon?: LucideIcon;
  /** your own drawing instead of a Lucide icon, given the colour and size */
  renderIcon?: (color: string, size: number) => ReactNode;
  onPress: () => void;
  /** the page or panel this row stands for is open */
  selected?: boolean;
  /** a keyboard shortcut, shown on hover (e.g. "⌘K") */
  hint?: string;
  /** muted text after the label (e.g. the open folder's name) */
  detail?: string;
  disabled?: boolean;
  accessibilityHint?: string;
};

/** A sidebar row: an outline icon and a label, quiet until hovered; the selected one is filled and a step bolder */
export function SidebarNavItem({
  label,
  icon: Icon,
  renderIcon,
  onPress,
  selected = false,
  hint,
  detail,
  disabled = false,
  accessibilityHint,
}: Props) {
  const c = usePipColors();
  const height = useRowHeight();
  const canHover = useCanHover();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const iconColor = disabled ? c.faint : c.ink;

  return (
    <Pressable
      role="button"
      aria-label={detail ? `${label}, ${detail}` : label}
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.row,
        { minHeight: height },
        hovered && !disabled && { backgroundColor: c.rim },
        (selected || pressed) && !disabled && { backgroundColor: c.field },
        disabled && styles.disabled,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <View style={styles.icon}>
        {renderIcon ? renderIcon(iconColor, 18) : Icon ? <Icon size={18} color={iconColor} strokeWidth={1.75} /> : null}
      </View>
      <Text numberOfLines={1} style={[styles.label, { color: c.ink, fontFamily: selected ? FONT.medium : FONT.regular }]}>
        {label}
      </Text>
      {detail ? (
        <Text numberOfLines={1} style={[styles.detail, { color: c.muted }]}>
          {detail}
        </Text>
      ) : null}
      {hint && canHover && (hovered || focusVisible) ? <Text style={[styles.hint, { color: c.muted }]}>{hint}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderRadius: 8, borderCurve: 'continuous' },
  icon: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1, fontSize: 14, lineHeight: 19 },
  detail: { flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  hint: { marginLeft: 'auto', fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
  disabled: { opacity: 0.45 },
});
