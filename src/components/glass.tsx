import { GlassView } from 'expo-glass-effect';
import { useSyncExternalStore } from 'react';
import { Platform, StyleSheet, type ColorValue, type ViewStyle } from 'react-native';

import { useLiquidGlass } from '@/context/glass-effect';
import { useStableColorScheme } from '@/theme/pip';

/**
 * Glass for any surface in the app (cards, panels, menus, sheets, buttons):
 * - 'liquid'  iOS 26 and later: Apple's Liquid Glass, drawn by <GlassBackdrop /> behind the surface's content
 * - 'frosted' browsers on Apple devices: a blur over a translucent tint (CSS backdrop-filter)
 * - 'none'    everywhere else: the surface's own solid colour, as before
 *
 * Use: give the container `glassSurface(mode, fill, dark)` in its style and put `<GlassBackdrop mode={mode} />` as its
 * first child. Rules from Apple's guidance: no opacity below 1 on a glass surface or around it (it flattens the glass),
 * and keep text on solid colour where reading matters (chat text stays solid).
 */
export type GlassMode = 'liquid' | 'frosted' | 'none';

// Browsers don't report the macOS version, so the frosted look applies on any Apple device's browser. It's checked
// after the page loads so the page drawn on the server matches.
const noSubscription = () => () => {};
function isAppleBrowser() {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '';
  return /mac|iphone|ipad/i.test(platform) || /Macintosh|iPhone|iPad/.test(navigator.userAgent);
}

export function useGlassMode(): GlassMode {
  const liquid = useLiquidGlass();
  const appleBrowser = useSyncExternalStore(noSubscription, isAppleBrowser, () => false);
  return liquid ? 'liquid' : appleBrowser ? 'frosted' : 'none';
}

/** Whether the app is drawing in dark mode (for the glass tint) */
export function useIsDark() {
  return useStableColorScheme() === 'dark';
}

/** The container's background for this glass mode: clear (liquid), frosted (web), or its solid fill (none) */
export function glassSurface(mode: GlassMode, fill: ColorValue, dark: boolean, strength: 'regular' | 'strong' = 'regular'): ViewStyle {
  if (mode === 'liquid') return { backgroundColor: 'transparent', overflow: 'hidden' };
  if (mode === 'none') return { backgroundColor: fill };
  // panels you read in (sheets, dialogs, the sidebar) get a stronger tint than small floating controls
  const alpha = strength === 'strong' ? (dark ? 0.78 : 0.8) : dark ? 0.58 : 0.62;
  return {
    backgroundColor: dark ? `rgba(48, 47, 44, ${alpha})` : `rgba(244, 241, 235, ${alpha})`,
    borderColor: dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.70)',
    ...(frosted as ViewStyle),
  };
}

// web-only style keys React Native's types don't list
const frosted = {
  backdropFilter: 'blur(22px) saturate(180%)',
  WebkitBackdropFilter: 'blur(22px) saturate(180%)',
} as unknown as ViewStyle;

/** Press feedback for glass controls: a small shrink (fading would flatten the glass) */
export const glassPressed: ViewStyle = { transform: [{ scale: 0.97 }] };

/** The Liquid Glass layer behind a surface's content (iOS 26+ only; nothing elsewhere) */
export function GlassBackdrop({
  mode,
  interactive = false,
  tint,
  dark,
}: {
  mode: GlassMode;
  interactive?: boolean;
  tint?: ColorValue;
  dark?: boolean;
}) {
  if (mode !== 'liquid') return null;
  return (
    <GlassView
      pointerEvents="none"
      glassEffectStyle="regular"
      isInteractive={interactive}
      tintColor={tint}
      colorScheme={dark === undefined ? 'auto' : dark ? 'dark' : 'light'}
      style={StyleSheet.absoluteFill}
    />
  );
}
