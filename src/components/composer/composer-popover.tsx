import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { BottomSheet, type BottomSheetSize } from '@/components/ui/bottom-sheet';
import { usePipColors } from '@/theme/pip';

import { MenuLayoutProvider } from './menu-rows';

export type ComposerPopoverProps = {
  visible: boolean;
  onClose: () => void;
  /** Escape or the Android back button on a page opened from a row: back to the first page instead of closing */
  onBack?: () => void;
  /** the menu's name for screen readers ("Add files and tools") */
  label: string;
  /** what the popover lines up with: it opens above this, 8 points away */
  anchorRef: RefObject<ComponentRef<typeof View> | null>;
  /** the button that opened it, which gets focus back when it closes (web) */
  returnFocusRef?: RefObject<ComponentRef<typeof View> | null>;
  /** left edges lined up (the "+" menu) or right edges (the model chip) */
  align?: 'left' | 'right';
  /** a bottom sheet (phones) instead of a popover */
  sheet: boolean;
  width?: number;
  /** changes when the menu shows another page, so focus moves to that page's first row */
  pageKey?: string;
  /** phones: how tall the sheet may get (the content decides under that) */
  size?: BottomSheetSize;
  /** iOS: once the menu has fully gone (see hooks/use-after-close) */
  onDismissed?: () => void;
  children: ReactNode;
};

const FOCUSABLE =
  '[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemradio"]:not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([aria-disabled="true"])';

/**
 * The message box's menus: on a computer a popover that opens upward from the box (rounded 14, at most 60% of the
 * window tall, scrolling past that), on a phone the shared bottom sheet (components/ui/bottom-sheet). Escape or a click outside
 * closes it; on the web the arrow keys move between rows, ← goes back from a page, and focus returns to the button.
 */
export function ComposerPopover({
  visible,
  onClose,
  onBack,
  label,
  anchorRef,
  returnFocusRef,
  align = 'left',
  sheet,
  width = 300,
  pageKey,
  size = 'medium',
  onDismissed,
  children,
}: ComposerPopoverProps) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const reduceMotion = useReducedMotion();
  const windowSize = useWindowDimensions();
  const menuRef = useRef<ComponentRef<typeof View>>(null);
  const [position, setPosition] = useState<{ left: number; bottom: number; width: number } | null>(null);

  // where the popover goes: above the anchor, kept inside the window
  useEffect(() => {
    if (!visible || sheet) return;
    anchorRef.current?.measureInWindow((x, y, anchorWidth) => {
      // wide windows (1024 and up): every composer popover is at most 300 wide
      const menuWidth = Math.min(windowSize.width >= 1024 ? Math.min(width, 300) : width, windowSize.width - 16);
      const wantedLeft = align === 'left' ? x : x + anchorWidth - menuWidth;
      const left = Math.max(8, Math.min(wantedLeft, windowSize.width - menuWidth - 8));
      setPosition({ left, bottom: Math.max(8, windowSize.height - y + 8), width: menuWidth });
    });
  }, [visible, sheet, anchorRef, align, width, windowSize.width, windowSize.height]);

  // the latest Back, read by the key handler (it changes every render, and the handler shouldn't be set up again)
  const backRef = useRef(onBack);
  useEffect(() => {
    backRef.current = onBack;
  });

  const close = () => onClose();

  // web: however it closed (Escape, a click outside, Tab or a row's action), focus goes back to the button that opened
  // it, unless the action already moved focus somewhere on purpose (the message box, a dialog)
  const wasVisible = useRef(visible);
  useEffect(() => {
    const closed = wasVisible.current && !visible;
    wasVisible.current = visible;
    if (!closed || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const timer = setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      (returnFocusRef?.current as unknown as { focus?: () => void } | null)?.focus?.();
    }, 60);
    return () => clearTimeout(timer);
  }, [visible, returnFocusRef]);

  // web: the first row takes focus, ↑/↓/Home/End move, ← goes back, → opens a row's page, Tab closes
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const rows = () => {
      const node = menuRef.current as unknown as { querySelectorAll?: (selector: string) => ArrayLike<HTMLElement> } | null;
      return node?.querySelectorAll ? Array.from(node.querySelectorAll(FOCUSABLE)) : [];
    };
    const timer = setTimeout(() => rows()[0]?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      const list = rows();
      if (!list.length) return;
      const index = list.indexOf(document.activeElement as HTMLElement);
      const move = (to: number) => {
        event.preventDefault();
        list[(to + list.length) % list.length]?.focus();
      };
      if (event.key === 'ArrowDown') move(index + 1);
      else if (event.key === 'ArrowUp') move(index < 0 ? list.length - 1 : index - 1);
      else if (event.key === 'Home') move(0);
      else if (event.key === 'End') move(list.length - 1);
      else if (event.key === 'ArrowLeft' && backRef.current) {
        event.preventDefault();
        backRef.current();
      } else if (event.key === 'ArrowRight' && index >= 0 && list[index]?.getAttribute('aria-haspopup')) {
        event.preventDefault();
        list[index]?.click();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, pageKey]);

  const surface = [{ backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow }, glassSurface(glass, c.card, dark, 'strong')];

  if (sheet) {
    // phones: the shared bottom sheet (handle, drag down or tap the scrim to close)
    return (
      <BottomSheet
        visible={visible}
        onClose={close}
        onBack={onBack}
        label={label}
        role="menu"
        size={size}
        contentRef={menuRef}
        onDismissed={onDismissed}>
        <MenuLayoutProvider value="sheet">{children}</MenuLayoutProvider>
      </BottomSheet>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onBack ?? close}
      onDismiss={onDismissed}
      statusBarTranslucent
      navigationBarTranslucent>
      <Pressable accessible={false} focusable={false} aria-hidden onPress={close} style={StyleSheet.absoluteFill} />
      <MenuLayoutProvider value="popover">
        {position ? (
          <View
            ref={menuRef}
            role="menu"
            aria-label={label}
            accessibilityViewIsModal
            style={[
              styles.popover,
              { left: position.left, bottom: position.bottom, width: position.width, maxHeight: windowSize.height * 0.6 },
              surface,
            ]}>
            <GlassBackdrop mode={glass} dark={dark} />
            <ScrollView contentContainerStyle={styles.popoverBody} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          </View>
        ) : null}
      </MenuLayoutProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  popover: {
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
  popoverBody: { padding: 6 },
});
