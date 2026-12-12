import { useEffect, useMemo, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { isDialogOpen } from '@/components/app-dialog';
import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { usePipColors } from '@/theme/pip';

import { DRAWER_MAX_WIDTH } from './sidebar-metrics';

type Props = {
  open: boolean;
  onClose: () => void;
  reduceMotion: boolean;
  topInset: number;
  bottomInset: number;
  /** false while a sheet opened from the drawer (chat actions, project editor) is on top: Escape and Back close that first */
  dismissable?: boolean;
  children: ReactNode;
};

/** The sidebar on phones and narrow windows: slides in from the left (85% of the width, at most 320) over a dim scrim */
export function SidebarDrawer({ open, onClose, reduceMotion, topInset, bottomInset, dismissable = true, children }: Props) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.round(Math.min(DRAWER_MAX_WIDTH, width * 0.85));
  const progress = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    if (!open) {
      progress.setValue(0);
      return;
    }
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [open, progress, reduceMotion]);

  // the web: Escape closes it, like the scrim (not while a dialog or a sheet opened from it is on top)
  useEffect(() => {
    if (!open || !dismissable || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDialogOpen()) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dismissable, onClose]);

  // Android: the back button closes the drawer instead of leaving the app
  useEffect(() => {
    if (!open || !dismissable || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [open, dismissable, onClose]);

  if (!open) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.overlay]} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.drawer,
          {
            width: drawerWidth,
            backgroundColor: c.sidebar,
            shadowColor: c.shadow,
            paddingTop: topInset + 4,
            paddingBottom: Math.max(bottomInset, 12),
            transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-drawerWidth, 0] }) }],
          },
          glassSurface(glass, c.sidebar, dark, 'strong'),
        ]}>
        <GlassBackdrop mode={glass} dark={dark} />
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 100, elevation: 100 },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    paddingHorizontal: 8,
    overflow: 'hidden',
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    borderCurve: 'continuous',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 8, height: 0 },
    zIndex: 101,
    elevation: 101,
  },
});
