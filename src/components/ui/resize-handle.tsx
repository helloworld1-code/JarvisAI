import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { usePipColors } from '@/theme/pip';

import { useWebTitle } from './focus-ring';

type Props = {
  /** what it resizes, for screen readers ("Resize the sidebar") */
  label: string;
  value: number;
  min: number;
  max: number;
  /** the width a double-click (or Enter) puts back */
  initial: number;
  onChange: (next: number) => void;
  /** the edge of its column it sits on: the sidebar's right edge, the right panel's left edge */
  edge: 'left' | 'right';
};

type Element = {
  addEventListener: (type: string, listener: (event: never) => void) => void;
  removeEventListener: (type: string, listener: (event: never) => void) => void;
  setAttribute: (name: string, value: string) => void;
  setPointerCapture?: (id: number) => void;
  releasePointerCapture?: (id: number) => void;
  matches?: (selector: string) => boolean;
};
type PointerLike = { pointerId: number; clientX: number; button: number; preventDefault: () => void };
type KeyLike = { key: string; shiftKey: boolean; preventDefault: () => void };

const STEP = 16;

/**
 * Web only: a thin strip on a column's edge that you drag to resize it, with a line that shows on hover, while
 * dragging and on keyboard focus. It is a focusable separator: arrow keys resize it (Shift for bigger steps), Home and
 * End go to the smallest and largest widths, and a double-click or Enter puts the default width back.
 */
export function ResizeHandle({ label, value, min, max, initial, onChange, edge }: Props) {
  const c = usePipColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [active, setActive] = useState<'hover' | 'drag' | 'focus' | null>(null);
  const latest = useRef({ value, min, max, initial, onChange, edge });
  useEffect(() => {
    latest.current = { value, min, max, initial, onChange, edge };
  });
  useWebTitle(ref, `${label}. Double-click for the default width.`);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const element = ref.current as unknown as Element | null;
    if (!element?.addEventListener) return;
    element.setAttribute('aria-orientation', 'vertical');
    // dragging the sidebar's right edge to the right widens it; the panel's left edge widens to the left
    const sign = () => (latest.current.edge === 'right' ? 1 : -1);
    let drag: { id: number; startX: number; startValue: number } | null = null;
    const body = document.body.style;

    const onPointerDown = (event: PointerLike) => {
      if (event.button !== 0) return;
      event.preventDefault();
      drag = { id: event.pointerId, startX: event.clientX, startValue: latest.current.value };
      element.setPointerCapture?.(event.pointerId);
      body.cursor = 'col-resize';
      body.userSelect = 'none';
      setActive('drag');
    };
    const onPointerMove = (event: PointerLike) => {
      if (!drag || event.pointerId !== drag.id) return;
      latest.current.onChange(drag.startValue + (event.clientX - drag.startX) * sign());
    };
    const endDrag = (event: PointerLike) => {
      if (!drag || event.pointerId !== drag.id) return;
      element.releasePointerCapture?.(event.pointerId);
      drag = null;
      body.cursor = '';
      body.userSelect = '';
      setActive(null);
    };
    const onDoubleClick = () => latest.current.onChange(latest.current.initial);
    const onKeyDown = (event: KeyLike) => {
      const { value: now, min: low, max: high, initial: start, onChange: change } = latest.current;
      const step = event.shiftKey ? STEP * 4 : STEP;
      let next: number | null = null;
      if (event.key === 'ArrowRight') next = now + step * sign();
      else if (event.key === 'ArrowLeft') next = now - step * sign();
      else if (event.key === 'Home') next = low;
      else if (event.key === 'End') next = high;
      else if (event.key === 'Enter') next = start;
      if (next === null) return;
      event.preventDefault();
      change(next);
    };
    const onEnter = () => setActive((current) => current ?? 'hover');
    const onLeave = () => setActive((current) => (current === 'hover' ? null : current));
    const onFocus = () => {
      let keyboard = true;
      try {
        keyboard = element.matches?.(':focus-visible') ?? true;
      } catch {
        // an older browser without :focus-visible
      }
      if (keyboard) setActive((current) => (current === 'drag' ? current : 'focus'));
    };
    const onBlur = () => setActive((current) => (current === 'focus' ? null : current));

    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', endDrag);
    element.addEventListener('pointercancel', endDrag);
    element.addEventListener('dblclick', onDoubleClick);
    element.addEventListener('keydown', onKeyDown);
    element.addEventListener('pointerenter', onEnter);
    element.addEventListener('pointerleave', onLeave);
    element.addEventListener('focus', onFocus);
    element.addEventListener('blur', onBlur);
    return () => {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', endDrag);
      element.removeEventListener('pointercancel', endDrag);
      element.removeEventListener('dblclick', onDoubleClick);
      element.removeEventListener('keydown', onKeyDown);
      element.removeEventListener('pointerenter', onEnter);
      element.removeEventListener('pointerleave', onLeave);
      element.removeEventListener('focus', onFocus);
      element.removeEventListener('blur', onBlur);
      if (drag) {
        body.cursor = '';
        body.userSelect = '';
      }
    };
  }, []);

  if (Platform.OS !== 'web') return null;
  return (
    <View
      ref={ref}
      role="separator"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      focusable
      style={[styles.handle, edge === 'right' ? styles.onRight : styles.onLeft]}>
      <View
        style={[
          styles.line,
          edge === 'right' ? styles.lineRight : styles.lineLeft,
          { backgroundColor: active === 'focus' ? c.ink : c.rim, opacity: active ? 1 : 0 },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // 6 wide, inside its column so it never covers the next one
  handle: { position: 'absolute', top: 0, bottom: 0, width: 6, zIndex: 5, cursor: 'col-resize', outlineStyle: 'none' } as never,
  onRight: { right: 0 },
  onLeft: { left: 0 },
  line: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  lineRight: { right: 0 },
  lineLeft: { left: 0 },
});
