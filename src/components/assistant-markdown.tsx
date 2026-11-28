import Markdown, { type MarkdownStyleMap } from '@ronradtke/react-native-markdown-display';
import { useMemo } from 'react';
import { Platform } from 'react-native';

type AssistantMarkdownProps = {
  content: string;
  dark: boolean;
  textColor: string;
  accent: string;
  border: string;
};

export function AssistantMarkdown({ content, dark, textColor, accent, border }: AssistantMarkdownProps) {
  const markdownStyles = useMemo<MarkdownStyleMap>(() => {
    const mutedSurface = dark ? '#20232D' : '#EEF1F7';
    const codeSurface = dark ? '#15171E' : '#F6F7FA';
    const monoFont = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

    return {
      body: { color: textColor, fontSize: 15, lineHeight: 23 },
      text: { color: textColor, fontSize: 15, lineHeight: 23 },
      textgroup: { color: textColor, fontSize: 15, lineHeight: 23 },
      paragraph: {
        color: textColor,
        fontSize: 15,
        lineHeight: 23,
        marginTop: 0,
        marginBottom: 8,
        flexWrap: 'wrap',
        width: '100%',
      },
      strong: { color: textColor, fontWeight: '700' },
      em: { color: textColor, fontStyle: 'italic' },
      s: { color: textColor, textDecorationLine: 'line-through' },
      heading1: { color: textColor, fontSize: 22, lineHeight: 29, fontWeight: '700', marginTop: 8, marginBottom: 5 },
      heading2: { color: textColor, fontSize: 19, lineHeight: 26, fontWeight: '700', marginTop: 7, marginBottom: 4 },
      heading3: { color: textColor, fontSize: 17, lineHeight: 24, fontWeight: '700', marginTop: 6, marginBottom: 3 },
      heading4: { color: textColor, fontSize: 16, lineHeight: 23, fontWeight: '700' },
      heading5: { color: textColor, fontSize: 15, lineHeight: 22, fontWeight: '700' },
      heading6: { color: textColor, fontSize: 14, lineHeight: 21, fontWeight: '700' },
      link: { color: accent, textDecorationLine: 'underline' },
      blockquote: {
        backgroundColor: dark ? 'rgba(255,255,255,0.045)' : 'rgba(30,50,90,0.045)',
        borderColor: accent,
        borderLeftWidth: 3,
        borderRadius: 8,
        marginLeft: 0,
        marginVertical: 6,
        paddingHorizontal: 10,
        paddingVertical: 5,
      },
      bullet_list_icon: { color: textColor, marginLeft: 1, marginRight: 8 },
      ordered_list_icon: { color: textColor, marginLeft: 1, marginRight: 8 },
      code_inline: {
        color: textColor,
        backgroundColor: mutedSurface,
        borderColor: border,
        borderRadius: 5,
        borderWidth: 0,
        fontFamily: monoFont,
        fontSize: 13,
        paddingHorizontal: 4,
        paddingVertical: 1,
      },
      code_block: {
        color: textColor,
        backgroundColor: codeSurface,
        borderColor: border,
        borderRadius: 9,
        fontFamily: monoFont,
        fontSize: 13,
        lineHeight: 19,
        padding: 10,
      },
      fence: { borderColor: border, borderRadius: 10, marginVertical: 6 },
      fence_header: {
        backgroundColor: mutedSurface,
        borderBottomColor: border,
        paddingHorizontal: 10,
        paddingVertical: 5,
      },
      fence_language_label: { color: textColor, fontFamily: monoFont, fontSize: 11 },
      fence_code: { backgroundColor: codeSurface, padding: 10 },
      // plain code text (titles, values, strings in HTML) gets no colour from the highlighter, so give it the
      // theme's normal text colour; otherwise it falls back to black and vanishes on the dark code block
      fence_token: { fontFamily: monoFont, fontSize: 13, lineHeight: 19, color: dark ? '#ABB2BF' : '#383A42' },
      hr: { backgroundColor: border, height: 1, marginVertical: 8 },
      table: { borderColor: border, borderRadius: 8 },
      tr: { borderColor: border },
      th: { padding: 6 },
      td: { padding: 6 },
      bullet_list: { marginBottom: 6 },
      ordered_list: { marginBottom: 6 },
    };
  }, [accent, border, dark, textColor]);

  return (
    <Markdown
      style={markdownStyles}
      colorScheme={dark ? 'dark' : 'light'}
      allowedImageHandlers={[]}
      defaultImageHandler={null}>
      {content}
    </Markdown>
  );
}
