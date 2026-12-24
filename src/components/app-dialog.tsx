import { useEffect, useSyncExternalStore } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { DialogWindow } from '@/components/dialog-window';
import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * Jarvis's own alerts and confirmations, in place of the system ones (on the web React Native's Alert does nothing,
 * and window.confirm shows the browser's "localhost says" box). Same shape as Alert.alert:
 *
 *   appAlert('Delete chat?', 'It can't be undone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress }])
 *
 * Mount <AppDialogHost /> once, at the root.
 */

export type DialogButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
type Dialog = { id: number; title: string; message?: string; buttons: DialogButton[] };

let queue: Dialog[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getCurrent = () => queue[0] ?? null;
const getServerCurrent = () => null;

export function appAlert(title: string, message?: string, buttons?: DialogButton[]) {
  queue = [...queue, { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }];
  emit();
}

/** True while a dialog is showing (so other Escape handlers can leave the key to it) */
export function isDialogOpen() {
  return queue.length > 0;
}

function close(dialog: Dialog, button?: DialogButton) {
  queue = queue.filter((item) => item.id !== dialog.id);
  emit();
  button?.onPress?.();
}

export function AppDialogHost() {
  const dialog = useSyncExternalStore(subscribe, getCurrent, getServerCurrent);
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const cancel = dialog?.buttons.find((button) => button.style === 'cancel');
  // wide windows (1024 and up): a 440-wide card with its buttons at the bottom right, sized to their labels
  const wide = useWindowDimensions().width >= 1024;

  // Escape cancels on the web
  useEffect(() => {
    if (!dialog || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(dialog, cancel);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, cancel]);

  if (!dialog) return null;
  // the cancel button first, the action last (closest to the thumb and the reading end)
  const ordered = [...dialog.buttons].sort((a, b) => Number(b.style === 'cancel') - Number(a.style === 'cancel'));
  const stacked = ordered.length > 2;

  return (
    <DialogWindow onClose={() => close(dialog, cancel)}>
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={cancel ? cancel.text : 'Close'}
          onPress={() => (cancel || dialog.buttons.length === 1 ? close(dialog, cancel ?? dialog.buttons[0]) : undefined)}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
        <View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[styles.card, wide && styles.wideCard, { backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow }, glassSurface(glass, c.card, dark, 'strong')]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]}>{dialog.title}</Text>
          {dialog.message ? <Text style={[styles.message, { color: c.muted }]}>{dialog.message}</Text> : null}
          <View style={[styles.buttons, stacked ? styles.buttonsStacked : wide && styles.buttonsRight]}>
            {ordered.map((button) => {
              const destructive = button.style === 'destructive';
              const isCancel = button.style === 'cancel';
              const background = destructive ? c.errorRim : isCancel ? c.field : c.button;
              const color = destructive ? '#FFFFFF' : isCancel ? c.ink : c.buttonText;
              return (
                <Pressable
                  key={button.text}
                  accessibilityRole="button"
                  onPress={() => close(dialog, button)}
                  style={({ pressed }) => [
                    styles.button,
                    !stacked && (wide ? styles.buttonCompact : styles.buttonInRow),
                    { backgroundColor: background, borderColor: isCancel ? c.fieldRim : background },
                    pressed && styles.pressed,
                  ]}>
                  <Text style={[styles.buttonLabel, { color }]}>{button.text}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </DialogWindow>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    borderRadius: 24,
    borderCurve: 'continuous',
    padding: 22,
    gap: 8,
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  wideCard: { maxWidth: 440 },
  title: { fontFamily: FONT.medium, fontSize: 18, lineHeight: 24, letterSpacing: -0.3 },
  message: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 21 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  buttonsStacked: { flexDirection: 'column-reverse' },
  button: { minHeight: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonInRow: { flex: 1 },
  buttonsRight: { justifyContent: 'flex-end' },
  buttonCompact: { minHeight: 40, borderRadius: 20, paddingHorizontal: 18, minWidth: 88 },
  buttonLabel: { fontFamily: FONT.medium, fontSize: 15 },
  pressed: { opacity: 0.75 },
});
