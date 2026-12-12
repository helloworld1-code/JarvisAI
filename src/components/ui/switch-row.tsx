import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

import { focusRingStyle, useFocusRing, useWebTitle } from './focus-ring';
import { Switch, type SwitchSize } from './switch';

export type SwitchRowProps = {
  label: string;
  /** one or two lines under the label */
  description?: string;
  value: boolean;
  /** as Switch: a returned promise shows the spinner and slides back if it fails */
  onValueChange: (next: boolean) => void | Promise<unknown>;
  size?: SwitchSize;
  disabled?: boolean;
  /** why it can't be changed: the tooltip on the web, and read after the label */
  disabledReason?: string;
  loading?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** A settings row: label and description on the left, the switch on the right; pressing anywhere on it toggles */
export function SwitchRow({
  label,
  description,
  value,
  onValueChange,
  size,
  disabled = false,
  disabledReason,
  loading = false,
  testID,
  style,
}: SwitchRowProps) {
  const c = usePipColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [hovered, setHovered] = useState(false);
  const [pending, setPending] = useState<boolean | null>(null);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(ref, disabled ? disabledReason : undefined);
  const busy = loading || pending !== null;
  const inactive = disabled || busy;
  const on = pending ?? value;
  // phones: a bigger switch by default, like the system's settings
  const switchSize: SwitchSize = size ?? (Platform.OS === 'web' ? 'md' : 'lg');

  const toggle = () => {
    if (inactive) return;
    const next = !value;
    const result = onValueChange(next);
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      setPending(next);
      (result as Promise<unknown>).then(
        () => setPending(null),
        () => setPending(null),
      );
    }
  };

  const webKeys =
    Platform.OS === 'web'
      ? ({
          onKeyDown: (event: { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void }) => {
            const key = event.key ?? event.nativeEvent?.key;
            if (key === ' ' || key === 'Spacebar') {
              event.preventDefault?.();
              toggle();
            }
          },
        } as object)
      : {};

  return (
    <Pressable
      ref={ref}
      testID={testID}
      role="switch"
      aria-checked={on}
      aria-label={disabled && disabledReason ? `${label}, ${disabledReason}` : label}
      accessibilityHint={description}
      aria-disabled={disabled || undefined}
      aria-busy={busy || undefined}
      disabled={inactive}
      onPress={toggle}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.row,
        { minHeight: Platform.OS === 'web' ? 44 : 52 },
        pressed && !inactive && { backgroundColor: c.field },
        focusVisible && focusRingStyle(c.ink),
        style,
      ]}
      {...webKeys}>
      <View style={[styles.text, disabled && styles.disabled]}>
        <Text style={[styles.label, { color: c.ink }]}>{label}</Text>
        {description ? (
          <Text numberOfLines={2} style={[styles.description, { color: c.muted }]}>
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        decorative
        value={on}
        onValueChange={() => undefined}
        size={switchSize}
        disabled={disabled}
        loading={busy}
        hovered={hovered && !inactive}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 24, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 10 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 20 },
  description: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  disabled: { opacity: 0.45 },
});
