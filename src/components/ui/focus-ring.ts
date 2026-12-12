import { useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, View, type NativeSyntheticEvent, type TargetedEvent, type ViewStyle } from 'react-native';

/**
 * The keyboard focus ring shared by the app's buttons and switches: a 2-point ring 2 points outside the control. On the
 * web it only shows for keyboard focus (the browser's :focus-visible), never after a click or tap.
 */
export function useFocusRing() {
  const [focusVisible, setFocusVisible] = useState(false);
  const onFocus = useCallback((event: NativeSyntheticEvent<TargetedEvent>) => {
    if (Platform.OS !== 'web') {
      setFocusVisible(true);
      return;
    }
    const target = event.target as unknown as { matches?: (selector: string) => boolean };
    let keyboard = true;
    try {
      keyboard = target.matches?.(':focus-visible') ?? true;
    } catch {
      // an older browser without :focus-visible: show the ring for any focus
    }
    setFocusVisible(keyboard);
  }, []);
  const onBlur = useCallback(() => setFocusVisible(false), []);
  return { focusVisible, onFocus, onBlur };
}

/** The ring itself, in the theme's ink colour (web draws it as an outline, so it never moves the layout) */
export function focusRingStyle(color: string): ViewStyle {
  return Platform.OS === 'web'
    ? { outlineStyle: 'solid', outlineWidth: 2, outlineColor: color, outlineOffset: 2 }
    : { borderWidth: 2, borderColor: color };
}

/**
 * Web only: the browser's own tooltip (the title attribute) on a control, for icon-only buttons. React Native for Web
 * doesn't pass `title` through, so it is set on the element directly.
 */
export function useWebTitle(ref: RefObject<ComponentRef<typeof View> | null>, title: string | undefined) {
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (Platform.OS !== 'web' || last.current === title) return;
    const element = ref.current as unknown as {
      setAttribute?: (name: string, value: string) => void;
      removeAttribute?: (name: string) => void;
    } | null;
    if (!element?.setAttribute) return;
    if (title) element.setAttribute('title', title);
    else element.removeAttribute?.('title');
    last.current = title;
  });
}
