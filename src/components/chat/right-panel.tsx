import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ResizeHandle } from '@/components/ui/resize-handle';
import { overlayOpen } from '@/hooks/use-app-shortcuts';
import { PANEL_RANGE } from '@/hooks/use-pane-widths';
import { usePipColors } from '@/theme/pip';

type Props = {
  /** docked: its own column beside the thread (1280 and wider); over: slides over the thread (1024 to 1279) */
  mode: 'docked' | 'over';
  width: number;
  /** web with a mouse: the left edge drags to resize it */
  resizable: boolean;
  onResize: (next: number) => void;
  onClose: () => void;
  reduceMotion: boolean;
  children: ReactNode;
};

/**
 * The right panel of the wide window (the Session panel, or a reply's Sources): a solid column beside the thread on
 * the widest windows, or a panel sliding over the thread, with a scrim behind it, on smaller wide ones. Over the
 * thread, a click on the scrim or Escape closes it.
 */
export function RightPanel({ mode, width, resizable, onResize, onClose, reduceMotion, children }: Props) {
  const c = usePipColors();
  const over = mode === 'over';
  const [slide] = useState(() => new Animated.Value(over && !reduceMotion ? 1 : 0));

  useEffect(() => {
    if (!over) return;
    if (reduceMotion) {
      slide.setValue(0);
      return;
    }
    Animated.timing(slide, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [over, reduceMotion, slide]);

  // Escape closes the panel while it covers the thread (when docked, Escape is left to the chat)
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!over || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      // a dialog, menu or the search box on top closes first
      if (event.key !== 'Escape' || event.defaultPrevented || overlayOpen()) return;
      event.preventDefault();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [over]);

  const column = (
    <View style={[styles.column, { width, borderColor: c.rim, backgroundColor: c.sidebar }, over && [styles.overColumn, { shadowColor: c.shadow }]]}>
      {children}
      {resizable ? (
        <ResizeHandle
          label="Resize the side panel"
          value={width}
          min={PANEL_RANGE.min}
          max={PANEL_RANGE.max}
          initial={PANEL_RANGE.initial}
          onChange={onResize}
          edge="left"
        />
      ) : null}
    </View>
  );

  if (!over) return column;
  return (
    // above the message box, which sits a layer up in the thread
    <View style={[StyleSheet.absoluteFill, styles.overLayer]} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close the side panel"
        // the scrim is for the mouse; the keyboard closes with Escape or the panel's own close button
        focusable={false}
        onPress={onClose}
        style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
      />
      <Animated.View
        style={[styles.overWrap, { width, transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }] }]}>
        {column}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { alignSelf: 'stretch', borderLeftWidth: StyleSheet.hairlineWidth },
  overLayer: { zIndex: 20 },
  overWrap: { position: 'absolute', top: 0, right: 0, bottom: 0 },
  overColumn: { flex: 1, shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: -6, height: 0 }, elevation: 12 },
});
