import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Keyboard, StyleSheet } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

/**
 * iOS: the dialog is drawn straight on the window, above every screen, sheet and menu. In a Modal of its own it would
 * never appear while another one (a menu, the agreement) is open or still closing: iOS opens them one at a time.
 */
export function DialogWindow({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    // nothing else puts the keyboard away here, and it would cover the buttons
    Keyboard.dismiss();
    const fade = Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [opacity]);
  return (
    <FullWindowOverlay>
      {/* VoiceOver's two-finger scrub closes it */}
      <Animated.View onAccessibilityEscape={onClose} style={[StyleSheet.absoluteFill, { opacity }]}>
        {children}
      </Animated.View>
    </FullWindowOverlay>
  );
}
