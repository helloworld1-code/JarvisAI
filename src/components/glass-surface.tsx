import type { ReactNode } from 'react';
import { GlassView } from 'expo-glass-effect';
import {
  StyleSheet,
  View,
  type ColorValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useLiquidGlass } from '@/context/glass-effect';

function withAlpha(hex: string, alpha: number) {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

type GlassSurfaceProps = {
  children: ReactNode;
  dark: boolean;
  accent: string;
  fallbackColor: ColorValue;
  style?: StyleProp<ViewStyle>;
  tintColor?: ColorValue;
  interactive?: boolean;
};

export function GlassSurface({
  children,
  dark,
  accent,
  fallbackColor,
  style,
  tintColor,
  interactive = false,
}: GlassSurfaceProps) {
  const liquidGlass = useLiquidGlass();
  const materialTint = tintColor ?? (dark ? 'rgba(12,15,22,0.30)' : 'rgba(246,248,253,0.24)');

  return (
    <View
      style={[
        styles.surface,
        {
          backgroundColor: liquidGlass ? 'transparent' : fallbackColor,
          borderColor: dark ? withAlpha(accent, 0.06) : 'rgba(32,43,76,0.08)',
          borderCurve: 'continuous',
          shadowColor: dark ? '#000000' : '#273858',
        },
        style,
      ]}>
      {liquidGlass ? (
        <GlassView
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          glassEffectStyle="regular"
          isInteractive={interactive}
          colorScheme={dark ? 'dark' : 'light'}
          tintColor={materialTint}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  content: { position: 'relative' },
});
