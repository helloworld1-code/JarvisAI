import { GlassView } from 'expo-glass-effect';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ColorValue, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { useLiquidGlass } from '@/context/glass-effect';
import { usePipColors, useStableColorScheme } from '@/theme/pip';

/**
 * Glass for any surface in the app (cards, panels, menus, sheets, buttons):
 * - 'liquid'  iOS 26 and later: Apple's Liquid Glass (expo-glass-effect's GlassView, the Regular variant)
 * - 'frosted' browsers on Apple devices: a blur over a translucent tint (CSS backdrop-filter)
 * - 'none'    everywhere else (Android, older iOS, other browsers, and browsers where the person asked for less
 *             transparency or more contrast, or that can't blur): the surface's own solid colour, as before
 *
 * Two ways to use it:
 * - the components in this folder (MaterialFallback, GlassGroup, GlassButton, GlassProminentButton, GlassFab), which
 *   make the decision for you, or
 * - by hand: give the container `glassSurface(mode, fill, dark)` in its style and put `<GlassBackdrop mode={mode} />`
 *   as its first child.
 *
 * Rules from Apple's guidance: glass is for the floating layer only (bars, the message box, floating buttons, sheets,
 * menus, voice controls); what you read (messages, code, diffs, lists, settings rows) stays solid. No glass on glass,
 * and no opacity below 1 on a glass surface or around it (it flattens the glass).
 */
export type GlassMode = 'liquid' | 'frosted' | 'none';

// Browsers don't report the macOS version, so the frosted look applies on any Apple device's browser that can blur,
// unless the person asked for less transparency or more contrast. It's checked after the page loads so the page drawn
// on the server matches, and again whenever those settings change.
const ACCESSIBILITY_QUERIES = ['(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)'];

function subscribeToWebSettings(onChange: () => void) {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return () => {};
  const lists = ACCESSIBILITY_QUERIES.map((query) => window.matchMedia(query));
  lists.forEach((list) => list.addEventListener?.('change', onChange));
  return () => lists.forEach((list) => list.removeEventListener?.('change', onChange));
}

function canFrost() {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '';
  const apple = /mac|iphone|ipad/i.test(platform) || /Macintosh|iPhone|iPad/.test(navigator.userAgent);
  if (!apple) return false;
  try {
    const blurs =
      typeof CSS === 'undefined' || !CSS.supports
        ? true
        : CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
    if (!blurs) return false;
    if (typeof window !== 'undefined' && window.matchMedia) {
      if (ACCESSIBILITY_QUERIES.some((query) => window.matchMedia(query).matches)) return false;
    }
  } catch {
    // an older browser that can't answer: keep the frosted look it had before
  }
  return true;
}

export function useGlassMode(): GlassMode {
  const liquid = useLiquidGlass();
  const frosted = useSyncExternalStore(subscribeToWebSettings, canFrost, () => false);
  return liquid ? 'liquid' : frosted ? 'frosted' : 'none';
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

/** Android has no glass: floating controls get a solid fill and this subtle shadow instead */
export const androidFloatingShadow: ViewStyle | null = Platform.OS === 'android' ? { elevation: 2 } : null;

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

/**
 * True for everything drawn on a floating material (the message box, a glass button group). Glass controls inside it
 * then draw a solid fill (or none) rather than glass of their own: never glass on glass.
 */
const OnMaterialContext = createContext(false);

export function useOnMaterial() {
  return useContext(OnMaterialContext);
}

/** Marks what's inside as sitting on (true) or off (false) a floating material */
export function MaterialLayer({ value, children }: { value: boolean; children: ReactNode }) {
  return <OnMaterialContext.Provider value={value}>{children}</OnMaterialContext.Provider>;
}

export type MaterialFallbackProps = ViewProps & {
  /** the solid fill where there is no glass (Android, older iOS, most browsers) */
  fill: ColorValue;
  /** 'strong' for panels you read in (sheets, dialogs): a more opaque frosted tint on the web */
  strength?: 'regular' | 'strong';
  /** the glass reacts to touch (iOS 26), for surfaces you press or type in */
  interactive?: boolean;
  /** colours the glass: only for the one primary action (see GlassProminentButton) */
  tint?: ColorValue;
  /** a floating control: the subtle shadow on Android, where there is no glass */
  floating?: boolean;
  /** draw in dark or light (defaults to the app's theme) */
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * One floating material, decided per platform: native Liquid Glass (Regular, via GlassBackdrop) on iOS 26+, the CSS frosted glass in
 * browsers on Apple devices, and the solid fill elsewhere (with a subtle shadow on Android). Everything inside is
 * marked as being on a material, so glass controls in it don't add glass of their own.
 */
export function MaterialFallback({
  fill,
  strength = 'regular',
  interactive = false,
  tint,
  floating = false,
  dark,
  style,
  children,
  ...view
}: MaterialFallbackProps) {
  const c = usePipColors();
  const mode = useGlassMode();
  const themeDark = useIsDark();
  const onMaterial = useOnMaterial();
  const isDark = dark ?? themeDark;
  const content = <MaterialLayer value>{children}</MaterialLayer>;

  // already on glass: this is just a plain container
  if (onMaterial) {
    return (
      <View {...view} style={style}>
        {content}
      </View>
    );
  }
  return (
    <View
      {...view}
      style={[
        // the theme's hairline edge (the frosted look brings its own)
        { borderColor: c.rim },
        glassSurface(mode, tint ?? fill, isDark, strength),
        mode === 'frosted' && tint ? { backgroundColor: tint } : null,
        mode === 'none' && floating && androidFloatingShadow,
        // last, so a border colour or shadow the caller sets wins; leave its border colour out to keep the frosted
        // edge, and never give it a background (that hides the glass)
        style,
      ]}>
      {/* iOS 26: the native glass, drawn behind the content like the app's other glass surfaces */}
      <GlassBackdrop mode={mode} interactive={interactive} tint={tint} dark={isDark} />
      {content}
    </View>
  );
}
