import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

import { DataView } from './data-view';
import { DOTS_PARTS } from './pip-loader-shape';

type Props = { color: ColorValue; style?: StyleProp<ViewStyle>; accessibilityLabel?: string };

/**
 * Three of Pip's LED dots, brightening one after another: the small loading sign in buttons and small spaces, in place
 * of a spinning circle. Web version: inline styles, animated by the page's own CSS (loader-css.ts); loading-dots.tsx
 * is the phone version.
 */
export function LoadingDots({ color, style, accessibilityLabel = 'Loading' }: Props) {
  return (
    <DataView accessibilityRole="progressbar" accessibilityLabel={accessibilityLabel} style={[DOTS_PARTS.row, style]}>
      {[0, 1, 2].map((index) => (
        <DataView key={index} dataSet={{ pip: `wave-${index}` }} style={[DOTS_PARTS.dot, { backgroundColor: color }]} />
      ))}
    </DataView>
  );
}
