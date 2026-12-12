import { useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';

import { focusRingStyle, useFocusRing, useWebTitle } from '@/components/ui/focus-ring';
import { usePipColors } from '@/theme/pip';

import { androidFloatingShadow, GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark, useOnMaterial } from './material';

type GlassControlProps = {
  /** what the button does: read by screen readers and the tooltip on the web (the buttons are icon-only) */
  accessibilityLabel: string;
  /** the tooltip, when it should say more than the label */
  tooltip?: string;
  accessibilityHint?: string;
  onPress?: () => void;
  /** the icon (or a short label for a capsule) */
  children: ReactNode;
  /** height, and width for a circle (44 by default: Apple's smallest tap size) */
  size?: number;
  /** a circle (icons) or a capsule (a short label) */
  shape?: 'circle' | 'capsule';
  /** a toggle that is on (Mute, incognito) */
  selected?: boolean;
  disabled?: boolean;
  /** draw a solid fill instead of glass, e.g. for a switched-on toggle or the danger style */
  solid?: { fill: ColorValue; border?: ColorValue };
  /** a wider tap area than the button (phones) */
  hitSlop?: number;
  /** web: what the button opens */
  ariaHasPopup?: 'menu' | 'dialog';
  ariaExpanded?: boolean;
  buttonRef?: RefObject<ComponentRef<typeof View> | null>;
  style?: StyleProp<ViewStyle>;
};

type ControlLook = {
  fill: ColorValue;
  hoverFill: ColorValue;
  tint?: ColorValue;
  border?: ColorValue;
  shadow?: boolean;
  /** the caller colours the icon itself when greyed out (Send) */
  keepIcon?: boolean;
};

function GlassControl({
  accessibilityLabel,
  tooltip,
  accessibilityHint,
  onPress,
  children,
  size = 44,
  shape = 'circle',
  selected,
  disabled = false,
  solid,
  hitSlop,
  ariaHasPopup,
  ariaExpanded,
  buttonRef,
  style,
  look,
}: GlassControlProps & { look: ControlLook }) {
  const c = usePipColors();
  const mode = useGlassMode();
  const dark = useIsDark();
  const onMaterial = useOnMaterial();
  const ownRef = useRef<ComponentRef<typeof View>>(null);
  const ref = buttonRef ?? ownRef;
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(ref, tooltip ?? accessibilityLabel);

  // glass only when it floats on its own: on another material (the message box, a glass card) or when asked for a
  // solid fill it draws solid, so there's never glass on glass. The tinted (prominent) one stays solid ink in
  // browsers, where the frosted look can't be tinted.
  const glassMode = solid || onMaterial || (look.tint && mode === 'frosted') ? 'none' : mode;
  const restFill = solid?.fill ?? look.fill;
  const fill = hovered && !disabled && !solid ? look.hoverFill : restFill;
  const slop = Platform.OS === 'web' ? undefined : hitSlop;

  return (
    <Pressable
      ref={ref}
      role="button"
      aria-label={accessibilityLabel}
      aria-disabled={disabled || undefined}
      aria-pressed={selected}
      aria-haspopup={ariaHasPopup}
      aria-expanded={ariaExpanded}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      hitSlop={slop}
      style={({ pressed }) => [
        styles.base,
        shape === 'circle' ? { width: size, height: size } : { height: size, minWidth: size, paddingHorizontal: 16 },
        { borderRadius: size / 2, borderColor: solid?.border ?? look.border ?? c.rim },
        glassSurface(glassMode, fill, dark),
        glassMode === 'none' && !onMaterial ? androidFloatingShadow : null,
        look.shadow && glassMode !== 'liquid' ? [styles.shadow, { shadowColor: c.shadow }] : null,
        pressed && !disabled && glassPressed,
        focusVisible && focusRingStyle(c.ink),
        style,
      ]}>
      <GlassBackdrop mode={glassMode} dark={dark} interactive={!disabled} tint={look.tint} />
      {/* greyed out by dimming the icon, never the glass */}
      <View style={[styles.content, disabled && !look.keepIcon && styles.disabled]}>{children}</View>
    </Pressable>
  );
}

/** A secondary floating button on glass: a circle for an icon, a capsule for a short label */
export function GlassButton(props: GlassControlProps) {
  const c = usePipColors();
  return <GlassControl {...props} look={{ fill: c.card, hoverFill: c.field }} />;
}

/**
 * The one primary action (Send): tinted with the theme's ink. The only glass that is tinted. On another material it
 * is a solid ink circle. Greyed out it takes the field colour.
 */
export function GlassProminentButton(props: GlassControlProps) {
  const c = usePipColors();
  const off = props.disabled;
  return (
    <GlassControl
      {...props}
      look={{
        fill: off ? c.field : c.button,
        hoverFill: off ? c.field : c.buttonPressed,
        tint: off ? undefined : c.button,
        border: 'transparent',
        keepIcon: true,
      }}
    />
  );
}

/** A round floating action button above the content (jump to latest), with a soft shadow where there's no glass */
export function GlassFab(props: GlassControlProps) {
  const c = usePipColors();
  return <GlassControl {...props} shape="circle" look={{ fill: c.card, hoverFill: c.field, shadow: true }} />;
}

const styles = StyleSheet.create({
  base: { borderWidth: 1, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  disabled: { opacity: 0.45 },
  shadow: { shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
});
