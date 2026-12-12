import type { ReactNode } from 'react';
import { StyleSheet, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { usePipColors } from '@/theme/pip';

type SurfaceProps = {
  children: ReactNode;
  /** the surface's fill where there is no glass */
  fallbackColor: ColorValue;
  style?: StyleProp<ViewStyle>;
  dark?: boolean;
  accent?: string;
  /** colours the glass, e.g. for a switched-on button */
  tintColor?: ColorValue;
  /** the glass reacts to touch (for controls you press) */
  interactive?: boolean;
};

/**
 * A floating control's surface (message bar, header buttons, bubbles): Liquid Glass on iOS 26+, frosted glass in
 * browsers on Apple devices, the flat Pip card elsewhere (see components/glass/material.tsx).
 */
export function Surface({ children, fallbackColor, style, dark, tintColor, interactive }: SurfaceProps) {
  const c = usePipColors();
  const mode = useGlassMode();
  const systemDark = useIsDark();
  const isDark = dark ?? systemDark;
  const fill = tintColor ?? fallbackColor;
  return (
    <View style={[styles.surface, { borderColor: c.rim }, glassSurface(mode, fill, isDark), mode === 'frosted' && tintColor ? { backgroundColor: tintColor } : null, style]}>
      <GlassBackdrop mode={mode} interactive={interactive} tint={tintColor} dark={isDark} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { borderWidth: 1, borderRadius: 24, borderCurve: 'continuous', overflow: 'hidden' },
});
