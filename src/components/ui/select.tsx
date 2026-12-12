import { Check, ChevronDown } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';

import { focusRingStyle, useFocusRing } from './focus-ring';

export type SelectOption<T extends string> = { id: T; label: string };

// how many selects are open right now, so a screen's own Escape handler (the Settings window) can leave the key to them
let openSelects = 0;
/** True while a Select's menu is showing */
export function isSelectOpen() {
  return openSelects > 0;
}

const MENU_MIN_WIDTH = 200;
const MENU_MAX_HEIGHT = 320;
const ROW_HEIGHT = Platform.OS === 'web' ? 36 : 44;

export type SelectProps<T extends string> = {
  /** what is being chosen (read by screen readers with the current choice) */
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (id: T) => void;
  /** stretches the button to its container's width (phone rows) */
  fullWidth?: boolean;
  disabled?: boolean;
};

/**
 * A choice of many in a small menu: an outline button showing the current choice and a ⌄, and a list that opens under
 * it (above it when there's no room). Works the same on the web, Android and the desktop app; on the web the arrow keys
 * move through the list and Escape closes it.
 */
export function Select<T extends string>({ label, value, options, onChange, fullWidth = false, disabled = false }: SelectProps<T>) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const optionRefs = useRef<(ComponentRef<typeof View> | null)[]>([]);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const current = options.find((option) => option.id === value) ?? options[0];
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  );

  // counted while open; let go a moment after closing, so the Escape that closed it doesn't also close the screen
  useEffect(() => {
    if (!open) return;
    openSelects += 1;
    return () => {
      setTimeout(() => {
        openSelects = Math.max(0, openSelects - 1);
      }, 0);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    // back to the button, so keyboard users carry on where they were
    if (Platform.OS === 'web') setTimeout(() => (anchorRef.current as unknown as { focus?: () => void } | null)?.focus?.(), 0);
  };

  const choose = (id: T) => {
    onChange(id);
    close();
  };

  const openMenu = () => {
    if (disabled) return;
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      const menuWidth = Math.min(Math.max(width, MENU_MIN_WIDTH), windowWidth - 16);
      const wanted = Math.min(MENU_MAX_HEIGHT, options.length * ROW_HEIGHT + 12);
      const below = windowHeight - (y + height) - 12;
      const above = y - 12;
      const showBelow = below >= wanted || below >= above;
      const maxHeight = Math.max(ROW_HEIGHT * 2, Math.min(wanted, showBelow ? below : above));
      // lined up with the button's right edge (the control sits on the right of its row), kept inside the window
      const left = Math.max(8, Math.min(x + width - menuWidth, windowWidth - menuWidth - 8));
      setPosition({ left, top: showBelow ? y + height + 4 : y - 4 - maxHeight, width: menuWidth, maxHeight });
      setOpen(true);
    });
  };

  // web: the current choice takes focus, the arrow keys move, Escape closes
  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    let focused = selectedIndex;
    const focusAt = (index: number) => {
      focused = (index + options.length) % options.length;
      (optionRefs.current[focused] as unknown as { focus?: () => void } | null)?.focus?.();
    };
    const timer = setTimeout(() => focusAt(selectedIndex), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        focusAt(focused + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        focusAt(focused - 1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        focusAt(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        focusAt(options.length - 1);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <>
      <Pressable
        ref={anchorRef}
        role="button"
        aria-label={`${label}: ${current?.label ?? ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        onPress={openMenu}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        hitSlop={Platform.OS === 'web' ? undefined : { top: 5, bottom: 5 }}
        style={({ pressed }) => [
          styles.button,
          { borderColor: c.fieldRim, backgroundColor: open || pressed || hovered ? c.field : 'transparent' },
          fullWidth && styles.fullWidth,
          disabled && styles.disabled,
          focusVisible && focusRingStyle(c.ink),
        ]}>
        <Text numberOfLines={1} style={[styles.buttonLabel, fullWidth && styles.grow, { color: c.ink }]}>
          {current?.label ?? ''}
        </Text>
        <ChevronDown size={16} color={c.muted} strokeWidth={1.75} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
        <Pressable accessible={false} focusable={false} aria-hidden onPress={close} style={StyleSheet.absoluteFill} />
        {position ? (
          <View
            // the web's listbox role (React Native's own list of roles leaves it out)
            role={'listbox' as 'list'}
            aria-label={label}
            accessibilityViewIsModal
            style={[
              styles.menu,
              {
                left: position.left,
                top: position.top,
                width: position.width,
                maxHeight: position.maxHeight,
                backgroundColor: c.card,
                borderColor: c.rim,
                shadowColor: c.shadow,
              },
              glassSurface(glass, c.card, dark, 'strong'),
            ]}>
            <GlassBackdrop mode={glass} dark={dark} />
            <ScrollView contentContainerStyle={styles.menuContent} keyboardShouldPersistTaps="handled">
              {options.map((option, index) => (
                <Option
                  key={option.id}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  label={option.label}
                  selected={option.id === value}
                  onPress={() => choose(option.id)}
                />
              ))}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </>
  );
}

function Option({
  label,
  selected,
  onPress,
  ref,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  ref: (node: ComponentRef<typeof View> | null) => void;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      ref={ref}
      role="option"
      aria-selected={selected}
      aria-label={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.option,
        { minHeight: ROW_HEIGHT },
        (hovered || pressed || focusVisible) && { backgroundColor: c.field },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Text numberOfLines={1} style={[styles.optionLabel, { color: c.ink }, selected && styles.optionSelected]}>
        {label}
      </Text>
      {/* the current choice is marked by a check, not by colour alone */}
      <View style={styles.check}>{selected ? <Check size={16} color={c.ink} strokeWidth={1.75} /> : null}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 34,
    maxWidth: 280,
    borderRadius: 17,
    borderWidth: 1,
    paddingLeft: 14,
    paddingRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
  },
  // maxWidth '100%' rather than undefined: the web keeps the 280 cap when a later style sets undefined
  fullWidth: { alignSelf: 'stretch', width: '100%', maxWidth: '100%', minHeight: 44, borderRadius: 22 },
  grow: { flex: 1 },
  disabled: { opacity: 0.45 },
  buttonLabel: { fontFamily: FONT.medium, fontSize: 14, flexShrink: 1 },
  menu: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  menuContent: { padding: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderRadius: 8, borderCurve: 'continuous' },
  optionLabel: { flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 14, lineHeight: 19 },
  optionSelected: { fontFamily: FONT.medium },
  check: { width: 16, height: 16 },
});
