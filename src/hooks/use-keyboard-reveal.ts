import { useCallback, useRef, type ComponentRef } from 'react';
import { Platform, type ScrollView, type View } from 'react-native';

/**
 * Keeps a focused field in view above the keyboard. Put `scrollRef` on a ScrollView (inside a KeyboardAvoidingView
 * with behavior "padding" on both platforms: Expo apps are edge-to-edge on Android, so the window no longer resizes for
 * the keyboard) and `contentRef` on the View that holds the fields. Call `reveal(fieldView)` when a field gets focus:
 * once the keyboard is up, the field is scrolled to near the top, so what follows it (the next field, the main button)
 * shows too.
 */
export function useKeyboardReveal(topGap = 110) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const contentRef = useRef<ComponentRef<typeof View>>(null);

  const reveal = useCallback(
    (target: ComponentRef<typeof View> | null) => {
      if (!target) return;
      // wait for the keyboard (and the padding it adds) to finish appearing
      setTimeout(
        () => {
          const scroll = scrollRef.current;
          const content = contentRef.current;
          if (!scroll || !content) return;
          target.measureLayout(
            content,
            (_x, y) => scroll.scrollTo({ y: Math.max(0, y - topGap), animated: true }),
            () => undefined,
          );
        },
        Platform.OS === 'ios' ? 150 : 300,
      );
    },
    [topGap],
  );

  return { scrollRef, contentRef, reveal };
}
