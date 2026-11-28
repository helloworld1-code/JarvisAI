import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

/**
 * One of the small buttons under a reply (copy, save, share, …): a quiet icon that gets a soft round background on
 * hover or press, and a small label under it ("Copy") once a mouse has rested on it for a moment, or the keyboard
 * focuses it. Below, so it never covers the reply. The whole 44 × 44 area responds to taps, with no overlap.
 */
export function ReplyActionButton({
  label,
  onPress,
  selected,
  children,
}: {
  /** what the button does, shown on hover and read by screen readers */
  label: string;
  onPress: () => void;
  selected?: boolean;
  children: ReactNode;
}) {
  const c = usePipColors();
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  // like a system tooltip: the label waits a moment, so passing over the row doesn't flash labels
  const [showTip, setShowTip] = useState(false);
  useEffect(() => {
    if (!pointed && !focused) {
      const hide = setTimeout(() => setShowTip(false), 0);
      return () => clearTimeout(hide);
    }
    const timer = setTimeout(() => setShowTip(true), focused ? 0 : 450);
    return () => clearTimeout(timer);
  }, [pointed, focused]);

  return (
    <View style={styles.slot}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={selected === undefined ? undefined : { selected }}
        hitSlop={{ top: 4, bottom: 4 }}
        onPress={onPress}
        onHoverIn={() => setPointed(true)}
        onHoverOut={() => setPointed(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.button}>
        {({ pressed }) => (
          <View style={[styles.circle, (pointed || pressed || focused) && { backgroundColor: c.field }, pressed && styles.pressed]}>
            {children}
          </View>
        )}
      </Pressable>
      {showTip ? (
        <View pointerEvents="none" style={styles.tipLane}>
          <View style={[styles.tip, { backgroundColor: c.ink, shadowColor: c.shadow }]}>
            <Text numberOfLines={1} style={[styles.tipText, { color: c.page }]}>
              {label}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { position: 'relative', alignItems: 'center' },
  button: { width: 44, height: 36, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  // a wide, invisible lane under the button so the label sits on one line, centred below the icon
  tipLane: { position: 'absolute', top: 38, left: -70, right: -70, alignItems: 'center', zIndex: 5 },
  tip: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  tipText: { fontFamily: FONT.medium, fontSize: 11, letterSpacing: 0.1 },
});
