import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, MaterialLayer, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { usePipColors } from '@/theme/pip';

/** How tall a sheet may get, as a share of the window: small for a few rows, large for long lists */
export type BottomSheetSize = 'small' | 'medium' | 'large';
const MAX_SHARE: Record<BottomSheetSize, number> = { small: 0.5, medium: 0.7, large: 0.92 };
// a drag down past this many points, or a quick flick, closes the sheet; anything less springs back
const CLOSE_DISTANCE = 90;
const CLOSE_VELOCITY = 0.9;
const nativeDriver = Platform.OS !== 'web';

export type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** Escape or the Android back button: back a step (a menu's page) instead of closing */
  onBack?: () => void;
  /** the sheet's name for screen readers */
  label: string;
  /** a menu of rows (the composer's menus) or a dialog with its own buttons */
  role?: 'menu' | 'dialog';
  /** at most half, 70% or nearly all of the window tall; the content decides the height under that */
  size?: BottomSheetSize;
  /** above the scrolling part, under the handle (a title, a search field); dragging it moves the sheet too */
  header?: ReactNode;
  /** false: the children lay themselves out (their own list) instead of sitting in a scroll view */
  scroll?: boolean;
  /** the panel holding the rows (for focus handling on the web) */
  contentRef?: Ref<ComponentRef<typeof View>>;
  /** iOS: once the sheet has fully gone (a share sheet or alert opened before that would be closed with it) */
  onDismissed?: () => void;
  children: ReactNode;
};

/**
 * One bottom sheet for every phone menu: it slides up over a dim scrim with a handle at the top, rounded 24 at its
 * top corners, on the floating glass layer (solid on Android and in most browsers). Drag the handle down, tap the
 * scrim, press Escape (web) or Back (Android) to close it. With Reduce Motion it appears and goes without sliding.
 */
export function BottomSheet({
  visible,
  onClose,
  onBack,
  label,
  role = 'dialog',
  size = 'medium',
  header,
  scroll = true,
  contentRef,
  onDismissed,
  children,
}: BottomSheetProps) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  // it starts below the window, so the first frame never shows it in place before it slides up
  const [offset] = useState(() => new Animated.Value(windowHeight));
  const [scrim] = useState(() => new Animated.Value(0));
  const closing = useRef(false);

  // the latest values for dismiss, which can finish after a closing slide
  const latest = useRef({ onClose, reduceMotion, windowHeight });
  useEffect(() => {
    latest.current = { onClose, reduceMotion, windowHeight };
  });

  // in: up from below the window (or straight in with Reduce Motion)
  useEffect(() => {
    if (!visible) return;
    closing.current = false;
    if (reduceMotion) {
      offset.setValue(0);
      scrim.setValue(1);
      return;
    }
    offset.setValue(windowHeight);
    scrim.setValue(0);
    Animated.parallel([
      Animated.timing(offset, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: nativeDriver }),
      Animated.timing(scrim, { toValue: 1, duration: 200, useNativeDriver: nativeDriver }),
    ]).start();
    // windowHeight is read once per opening: a rotation while it is open needs no new slide
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduceMotion, offset, scrim]);

  const dismiss = () => {
    if (closing.current) return;
    closing.current = true;
    const { onClose: close, reduceMotion: still, windowHeight: height } = latest.current;
    if (still) {
      close();
      return;
    }
    Animated.parallel([
      Animated.timing(offset, { toValue: height, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: nativeDriver }),
      Animated.timing(scrim, { toValue: 0, duration: 180, useNativeDriver: nativeDriver }),
    ]).start(() => close());
  };
  const springBack = () => Animated.spring(offset, { toValue: 0, bounciness: 0, speed: 18, useNativeDriver: nativeDriver }).start();

  // dragging the handle (or the header) down moves the sheet with your finger; let go far or fast enough and it closes.
  // Plain responder events, so it works the same with touch (iOS, Android) and the mouse (web).
  const dragFrom = useRef<{ y: number; lastY: number; lastTime: number; speed: number } | null>(null);
  const drag = {
    onStartShouldSetResponderCapture: (event: GestureResponderEvent) => {
      const { pageY, timestamp } = event.nativeEvent;
      dragFrom.current = { y: pageY, lastY: pageY, lastTime: timestamp, speed: 0 };
      return false;
    },
    onMoveShouldSetResponder: (event: GestureResponderEvent) => !!dragFrom.current && event.nativeEvent.pageY - dragFrom.current.y > 4,
    onResponderMove: (event: GestureResponderEvent) => {
      const from = dragFrom.current;
      if (!from) return;
      const { pageY, timestamp } = event.nativeEvent;
      const elapsed = timestamp - from.lastTime;
      if (elapsed > 0) from.speed = (pageY - from.lastY) / elapsed;
      from.lastY = pageY;
      from.lastTime = timestamp;
      offset.setValue(Math.max(0, pageY - from.y));
    },
    onResponderRelease: (event: GestureResponderEvent) => {
      const from = dragFrom.current;
      dragFrom.current = null;
      if (from && (event.nativeEvent.pageY - from.y > CLOSE_DISTANCE || from.speed > CLOSE_VELOCITY)) dismiss();
      else springBack();
    },
    onResponderTerminate: () => {
      dragFrom.current = null;
      springBack();
    },
  };

  const maxHeight = Math.round(windowHeight * MAX_SHARE[size]);
  const bottomPad = Math.max(insets.bottom, 12) + 4;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onBack ?? dismiss}
      onDismiss={onDismissed}
      statusBarTranslucent
      navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: scrim }]}>
        <Pressable
          // the scrim is for touch and the mouse; the keyboard closes with Escape, screen readers with their escape gesture
          accessible={false}
          focusable={false}
          aria-hidden
          onPress={dismiss}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
      </Animated.View>
      {/* a text field in the sheet (renaming a chat, searching commands) keeps it above the keyboard */}
      <KeyboardAvoidingView style={styles.holder} pointerEvents="box-none" behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <Animated.View
          ref={contentRef}
          role={role}
          aria-label={label}
          aria-modal
          accessibilityViewIsModal
          // iOS VoiceOver's two-finger scrub closes it
          {...(Platform.OS === 'ios' ? { onAccessibilityEscape: dismiss } : null)}
          style={[
            styles.sheet,
            { maxHeight, paddingBottom: bottomPad, transform: [{ translateY: offset }] },
            { backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow },
            glassSurface(glass, c.card, dark, 'strong'),
          ]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <MaterialLayer value>
            <View {...drag}>
              <View style={styles.grabZone}>
                <View style={[styles.handle, { backgroundColor: c.fieldRim }]} />
              </View>
              {header}
            </View>
            {scroll ? (
              <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.body}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {children}
              </ScrollView>
            ) : (
              <View style={[styles.scroll, styles.body]}>{children}</View>
            )}
          </MaterialLayer>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  holder: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    overflow: 'hidden',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  // the whole strip along the top takes the drag, not just the small handle
  grabZone: { height: 24, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 5, borderRadius: 3 },
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 10, paddingBottom: 6 },
});
