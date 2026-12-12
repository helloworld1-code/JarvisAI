import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { FONT, usePipColors, type PipPalette } from '@/theme/pip';

import { focusRingStyle, useFocusRing } from './focus-ring';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'link' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

// sm 28 (menus, rows), md 34 (the default), lg 44 (phones, main actions); pill-shaped like the rest of Jarvis
const SIZES = {
  sm: { height: 28, paddingHorizontal: 10, fontSize: 13, icon: 16, gap: 6 },
  md: { height: 34, paddingHorizontal: 14, fontSize: 14, icon: 16, gap: 8 },
  lg: { height: 44, paddingHorizontal: 18, fontSize: 15, icon: 18, gap: 8 },
} as const;

type Look = { background: string; hover: string; pressed: string; border: string; text: string };

function look(variant: ButtonVariant, c: PipPalette): Look {
  switch (variant) {
    case 'primary':
      return { background: c.button, hover: c.buttonPressed, pressed: c.buttonPressed, border: 'transparent', text: c.buttonText };
    case 'destructive':
      // the red-tinted pill used by Log out and Delete account
      return { background: c.dangerFill, hover: c.dangerFill, pressed: c.errorFill, border: c.errorRim, text: c.error };
    case 'ghost':
      return { background: 'transparent', hover: c.field, pressed: c.field, border: 'transparent', text: c.ink };
    case 'link':
      return { background: 'transparent', hover: 'transparent', pressed: 'transparent', border: 'transparent', text: c.ink };
    default:
      // secondary and outline are the same button: a thin rim, filled on hover
      return { background: 'transparent', hover: c.field, pressed: c.field, border: c.fieldRim, text: c.ink };
  }
}

export type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** an outline icon before the label (lucide-react-native) */
  icon?: LucideIcon;
  /** a › after the label, for a button that opens another page or menu */
  chevron?: boolean;
  disabled?: boolean;
  /** shows a spinner in place of the icon and ignores presses; the label stays */
  loading?: boolean;
  /** stretches to its container's width (phone dialogs) */
  fullWidth?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** Jarvis's button: primary, secondary/outline, ghost, text link or destructive, in three sizes */
export function Button({
  label,
  onPress,
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  chevron = false,
  disabled = false,
  loading = false,
  fullWidth = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}: ButtonProps) {
  const c = usePipColors();
  const metrics = SIZES[size];
  const colors = look(variant, c);
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const inactive = disabled || loading;
  const isLink = variant === 'link';

  return (
    <Pressable
      testID={testID}
      role="button"
      aria-label={accessibilityLabel ?? label}
      aria-disabled={inactive || undefined}
      aria-busy={loading || undefined}
      accessibilityHint={accessibilityHint}
      disabled={inactive}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      // phones: a small button still answers taps across a 44-point area
      hitSlop={metrics.height < 44 ? { top: (44 - metrics.height) / 2, bottom: (44 - metrics.height) / 2 } : undefined}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: metrics.height,
          borderRadius: metrics.height / 2,
          paddingHorizontal: isLink ? 2 : metrics.paddingHorizontal,
          gap: metrics.gap,
          backgroundColor: pressed && !inactive ? colors.pressed : hovered && !inactive ? colors.hover : colors.background,
          borderColor: colors.border,
        },
        fullWidth && styles.fullWidth,
        pressed && !inactive && !isLink && styles.pressed,
        inactive && styles.disabled,
        focusVisible && focusRingStyle(c.ink),
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={colors.text} style={{ width: metrics.icon, height: metrics.icon }} />
      ) : Icon ? (
        <Icon size={metrics.icon} color={colors.text} strokeWidth={1.75} />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          { color: colors.text, fontSize: metrics.fontSize },
          isLink && styles.linkLabel,
          isLink && hovered && !inactive && styles.linkHovered,
        ]}>
        {label}
      </Text>
      {chevron ? (
        <View style={styles.chevron}>
          <ChevronRight size={metrics.icon} color={colors.text} strokeWidth={1.75} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', borderWidth: 1 },
  fullWidth: { alignSelf: 'stretch' },
  // a press: a step darker and a touch smaller
  pressed: { transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.45 },
  label: { fontFamily: FONT.medium, flexShrink: 1 },
  linkLabel: { textDecorationLine: 'underline' },
  linkHovered: { opacity: 0.75 },
  chevron: { marginRight: -4 },
});
