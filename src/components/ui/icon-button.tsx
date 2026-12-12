import type { LucideIcon } from 'lucide-react-native';
import { useRef, useState, type ReactNode, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { usePipColors } from '@/theme/pip';

import { focusRingStyle, useFocusRing, useWebTitle } from './focus-ring';

export type IconButtonSize = 28 | 32 | 36 | 40;

export type IconButtonProps = {
  /** what the button does: read by screen readers and shown as the tooltip on the web (required, the button has no text) */
  accessibilityLabel: string;
  onPress?: () => void;
  /** an outline icon (lucide-react-native) … */
  icon?: LucideIcon;
  /** … or your own drawing, given the colour to use */
  renderIcon?: (color: string, size: number) => ReactNode;
  size?: IconButtonSize;
  /** for a toggle-like button (a panel that is open, a tool that is on) */
  selected?: boolean;
  disabled?: boolean;
  loading?: boolean;
  /** the tooltip, when it should say more than the label (e.g. a keyboard shortcut) */
  tooltip?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** A square icon-only button (28, 32, 36 or 40 points), quiet until hovered, with a 44-point tap area on phones */
export function IconButton({
  accessibilityLabel,
  onPress,
  icon: Icon,
  renderIcon,
  size = 32,
  selected,
  disabled = false,
  loading = false,
  tooltip,
  accessibilityHint,
  testID,
  style,
}: IconButtonProps) {
  const c = usePipColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(ref, tooltip ?? accessibilityLabel);
  const inactive = disabled || loading;
  // icons: 16 in the smallest button, 18 in the rest
  const iconSize = size <= 28 ? 16 : 18;
  const color = selected ? c.ink : c.muted;
  const slop = Platform.OS === 'web' ? 0 : Math.max(0, (44 - size) / 2);

  return (
    <Pressable
      ref={ref}
      testID={testID}
      role="button"
      aria-label={accessibilityLabel}
      aria-disabled={inactive || undefined}
      aria-busy={loading || undefined}
      aria-pressed={selected}
      accessibilityHint={accessibilityHint}
      disabled={inactive}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      hitSlop={slop ? { top: slop, bottom: slop, left: slop, right: slop } : undefined}
      style={({ pressed }) => [
        styles.base,
        { width: size, height: size, borderRadius: size <= 28 ? 6 : 8 },
        (selected || ((hovered || pressed) && !inactive)) && { backgroundColor: c.field },
        pressed && !inactive && styles.pressed,
        inactive && styles.disabled,
        focusVisible && focusRingStyle(c.ink),
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : renderIcon ? (
        renderIcon(hovered ? c.ink : color, iconSize)
      ) : Icon ? (
        <Icon size={iconSize} color={hovered ? c.ink : color} strokeWidth={1.75} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.96 }] },
  disabled: { opacity: 0.45 },
});
