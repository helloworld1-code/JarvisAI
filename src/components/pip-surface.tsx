import type { ReactNode } from 'react';
import { StyleSheet, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { usePipColors } from '@/theme/pip';

type SurfaceProps = {
  children: ReactNode;
  /** the surface's fill (the name matches the old glass surface's prop) */
  fallbackColor: ColorValue;
  style?: StyleProp<ViewStyle>;
  // accepted so existing call sites keep working; the Pip look has no glass
  dark?: boolean;
  accent?: string;
  tintColor?: ColorValue;
  interactive?: boolean;
};

/** A flat card in the Pip look: a fill, a faint rim and continuous corners */
export function Surface({ children, fallbackColor, style }: SurfaceProps) {
  const c = usePipColors();
  return <View style={[styles.surface, { backgroundColor: fallbackColor, borderColor: c.rim }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  surface: { borderWidth: 1, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden' },
});
