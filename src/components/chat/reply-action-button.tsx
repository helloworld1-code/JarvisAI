import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';

import { FONT, usePipColors } from '@/theme/pip';

// the web: 28-point buttons; phones: the same 28-point circle in a 44-point square, so every tap lands
const BOX = Platform.OS === 'web' ? 28 : 44;

/**
 * One of the small buttons under a reply (copy, save, share, …): a quiet icon that gets a soft round background on
 * hover or press, and a small label under it ("Copy") once a mouse has rested on it for a moment, or the keyboard
 * focuses it. Below, so it never covers the reply (or to its left, for a button in a box's top-right corner). On the
 * web each button is its 28-point circle; on phones the circle sits in a 44-point square, with no overlap.
 */
export function ReplyActionButton({
  label,
  onPress,
  selected,
  tipSide = 'below',
  children,
}: {
  /** what the button does, shown on hover and read by screen readers */
  label: string;
  onPress: () => void;
  selected?: boolean;
  /**
   * where the label shows: under the icon, or to its left — for a button in a box's top-right corner, where the strip
   * beside it is empty, a label below would cover the text and a centred one would be cut off at the box's edge
   */
  tipSide?: 'below' | 'left';
  children: ReactNode;
}) {
  const c = usePipColors();
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const ring = useFocusRing();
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
        onPress={onPress}
        onHoverIn={() => setPointed(true)}
        onHoverOut={() => setPointed(false)}
        onFocus={(event) => {
          setFocused(true);
          ring.onFocus(event);
        }}
        onBlur={() => {
          setFocused(false);
          ring.onBlur();
        }}
        style={styles.button}>
        {({ pressed }) => (
          <View
            style={[
              styles.circle,
              (pointed || pressed || focused) && { backgroundColor: c.field },
              pressed && styles.pressed,
              ring.focusVisible && focusRingStyle(c.ink),
            ]}>
            {children}
          </View>
        )}
      </Pressable>
      {showTip ? (
        <View pointerEvents="none" style={tipSide === 'left' ? styles.tipLaneLeft : styles.tipLane}>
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
  button: { width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  // a wide, invisible lane under the button so the label sits on one line, centred below the icon
  tipLane: { position: 'absolute', top: BOX + 4, left: -70, right: -70, alignItems: 'center', zIndex: 5 },
  // or a lane to the left of the button, the label's end 6 points from the icon, level with it
  tipLaneLeft: { position: 'absolute', top: 0, bottom: 0, right: BOX + 6, width: 180, alignItems: 'flex-end', justifyContent: 'center', zIndex: 5 },
  tip: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  tipText: { fontFamily: FONT.medium, fontSize: 11, letterSpacing: 0.1 },
});
