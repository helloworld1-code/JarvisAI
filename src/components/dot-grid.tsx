import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';

import { useStableColorScheme } from '@/theme/pip';

/**
 * The dot-grid paper behind Jarvis's screens: evenly spaced dots, faded black in light mode and faded white in dark.
 * Drawn as a repeating pattern (not an image), so it stays crisp at any size and costs nothing to load. Put it first
 * inside a screen's root view; it fills the screen behind everything and ignores touches.
 */
const SPACING = 22;
const RADIUS = 1;

export function DotGrid() {
  const dark = useStableColorScheme() === 'dark';
  // each grid needs its own pattern id: on the web, screens kept behind the visible one (e.g. Sign in under Create
  // account) are still in the page, and a shared id would point the visible grid at a hidden pattern
  const patternId = `jarvis-dots-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const dot = dark ? 'rgba(255,255,255,0.12)' : 'rgba(30,28,25,0.16)';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={patternId} x={0} y={0} width={SPACING} height={SPACING} patternUnits="userSpaceOnUse">
            <Circle cx={SPACING / 2} cy={SPACING / 2} r={RADIUS} fill={dot} />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${patternId})`} />
      </Svg>
    </View>
  );
}
