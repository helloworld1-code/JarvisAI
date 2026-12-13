import { useCallback, useLayoutEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, StyleSheet, TextInput, useWindowDimensions, type TextInputProps } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

const LINE = 24;
const PADDING_Y = 4;

export type ComposerTextareaProps = Omit<TextInputProps, 'style' | 'multiline'> & {
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  /** lines shown while empty: 1 in a chat, 2 on the empty home screen (3 in a wide window) */
  minLines?: 1 | 2 | 3;
  /** the most lines it grows to before scrolling (phones: 6); otherwise 40% of the window */
  maxLines?: number;
};

/**
 * The message box's text field: no border or fill of its own (the card around it has them). It starts one line tall
 * (two on the empty home screen) and grows with what you type up to 40% of the window (six lines on phones), then scrolls.
 */
export function ComposerTextarea({ inputRef, minLines = 1, maxLines, value, onContentSizeChange, ...props }: ComposerTextareaProps) {
  const c = usePipColors();
  const { height: windowHeight } = useWindowDimensions();
  const minHeight = minLines * LINE + PADDING_Y * 2;
  const maxHeight = Math.max(minHeight, maxLines ? maxLines * LINE + PADDING_Y * 2 : Math.round(windowHeight * 0.4));
  const [nativeHeight, setNativeHeight] = useState(minHeight);
  const own = useRef<ComponentRef<typeof TextInput> | null>(null);
  const setRef = useCallback(
    (node: ComponentRef<typeof TextInput> | null) => {
      own.current = node;
      inputRef.current = node;
    },
    [inputRef],
  );

  // web: the textarea is measured after each change (shrinking first, so deleting lines makes it smaller again)
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const element = own.current as unknown as { style: { height: string; overflowY: string }; scrollHeight: number } | null;
    if (!element?.style) return;
    element.style.height = 'auto';
    const wanted = Math.min(Math.max(element.scrollHeight, minHeight), maxHeight);
    element.style.height = `${wanted}px`;
    element.style.overflowY = element.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value, minHeight, maxHeight]);

  return (
    <TextInput
      {...props}
      ref={setRef}
      value={value}
      multiline
      // a web textarea is two rows tall unless told otherwise
      numberOfLines={Platform.OS === 'web' ? 1 : undefined}
      placeholderTextColor={c.placeholder}
      onContentSizeChange={(event) => {
        if (Platform.OS !== 'web') setNativeHeight(Math.min(Math.max(event.nativeEvent.contentSize.height, minHeight), maxHeight));
        onContentSizeChange?.(event);
      }}
      style={[
        styles.input,
        { color: c.ink, minHeight, maxHeight },
        Platform.OS !== 'web' && { height: value ? nativeHeight : minHeight },
        Platform.OS === 'web' && styles.web,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    flex: 1,
    minWidth: 0,
    fontFamily: FONT.regular,
    fontSize: 15,
    lineHeight: LINE,
    paddingHorizontal: 6,
    paddingVertical: PADDING_Y,
    textAlignVertical: 'top',
    includeFontPadding: false,
  },
  // the card shows focus, so the browser's own outline is left off
  web: { outlineStyle: 'none' } as object,
});
