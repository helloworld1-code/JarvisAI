import { GlassContainer } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { View, type ColorValue, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { MaterialFallback, useGlassMode, useOnMaterial } from './material';

type GlassGroupProps = ViewProps & {
  /**
   * Leave out for a row of separate glass controls (the voice controls, the phone's top-bar buttons): on iOS 26 they
   * share one GlassContainer, so neighbouring glass blends together. Give a fill when the whole group is one glass
   * panel (the message box): its controls then sit on that panel without glass of their own.
   */
  fill?: ColorValue;
  /** with a fill: the glass reacts to touch (iOS 26) */
  interactive?: boolean;
  /** how close neighbouring glass controls get before they start to blend (iOS 26) */
  spacing?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** One container for neighbouring glass controls, so they read as one group (see components/glass/material.tsx) */
export function GlassGroup({ fill, interactive, spacing, style, children, ...view }: GlassGroupProps) {
  const mode = useGlassMode();
  const onMaterial = useOnMaterial();
  if (fill !== undefined) {
    return (
      <MaterialFallback {...view} fill={fill} interactive={interactive} floating style={style}>
        {children}
      </MaterialFallback>
    );
  }
  if (mode === 'liquid' && !onMaterial) {
    return (
      <GlassContainer {...view} spacing={spacing} style={style}>
        {children}
      </GlassContainer>
    );
  }
  return (
    <View {...view} style={style}>
      {children}
    </View>
  );
}
