import type { ReactNode } from 'react';
import { StyleSheet, View, type ColorValue, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { usePipColors } from '@/theme/pip';

import { MaterialLayer } from './material';

type SurfaceProps = ViewProps & {
  /** the card's fill (the theme's card colour by default) */
  fill?: ColorValue;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * A solid content card: what you read (messages, code, diffs, approval and changed-files cards, lists, settings rows)
 * never sits on glass. Glass controls placed on it may float with their own glass again.
 */
export function Surface({ fill, style, children, ...view }: SurfaceProps) {
  const c = usePipColors();
  return (
    <View {...view} style={[styles.surface, { backgroundColor: fill ?? c.card, borderColor: c.rim }, style]}>
      <MaterialLayer value={false}>{children}</MaterialLayer>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { borderWidth: 1, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden' },
});
