import Markdown, { type MarkdownStyleMap } from '@ronradtke/react-native-markdown-display';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useMemo } from 'react';
import { appAlert } from '@/components/app-dialog';
import { FONT } from '@/theme/pip';

type AssistantMarkdownProps = {
  content: string;
  dark: boolean;
  textColor: string;
  accent: string;
  border: string;
};

/**
 * Links in AI replies can point anywhere, so they never open on tap: you see the full address first and choose.
 * Only web and email links can be opened at all.
 */
function confirmLink(url: string) {
  const safe = /^(https?:|mailto:)/i.test(url.trim());
  if (!safe) {
    appAlert('This link can\u2019t be opened', `Jarvis only opens web and email links.\n\n${url}`);
    return false;
  }
  appAlert('Open this link?', url, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open link', onPress: () => void Linking.openURL(url).catch(() => undefined) },
  ]);
  // false: the markdown view doesn't open it by itself
  return false;
}

export function AssistantMarkdown({ content, dark, textColor, accent, border }: AssistantMarkdownProps) {
  const markdownStyles = useMemo<MarkdownStyleMap>(() => {
    const mutedSurface = dark ? '#20232D' : '#EEF1F7';
    const codeSurface = dark ? '#15171E' : '#F6F7FA';
    // Jarvis's replies use the app's own type: Geist for text, Geist Mono for code
    const monoFont = FONT.code;

    return {
      body: { color: textColor, fontFamily: FONT.regular, fontSize: 15, lineHeight: 23 },
      text: { color: textColor, fontFamily: FONT.regular, fontSize: 15, lineHeight: 23 },
      textgroup: { color: textColor, fontFamily: FONT.regular, fontSize: 15, lineHeight: 23 },
      paragraph: {
        color: textColor,
        fontFamily: FONT.regular,
        fontSize: 15,
        lineHeight: 23,
        marginTop: 0,
        marginBottom: 8,
        flexWrap: 'wrap',
        width: '100%',
      },
      strong: { color: textColor, fontFamily: FONT.semibold },
      // the real italic face (fontStyle stays normal so the web doesn't slant it a second time)
      em: { color: textColor, fontFamily: FONT.italic, fontStyle: 'normal' },
      s: { color: textColor, textDecorationLine: 'line-through' },
      heading1: { color: textColor, fontSize: 22, lineHeight: 29, fontFamily: FONT.semibold, marginTop: 8, marginBottom: 5 },
      heading2: { color: textColor, fontSize: 19, lineHeight: 26, fontFamily: FONT.semibold, marginTop: 7, marginBottom: 4 },
      heading3: { color: textColor, fontSize: 17, lineHeight: 24, fontFamily: FONT.semibold, marginTop: 6, marginBottom: 3 },
      heading4: { color: textColor, fontSize: 16, lineHeight: 23, fontFamily: FONT.semibold },
      heading5: { color: textColor, fontSize: 15, lineHeight: 22, fontFamily: FONT.semibold },
      heading6: { color: textColor, fontSize: 14, lineHeight: 21, fontFamily: FONT.semibold },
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
      bullet_list_icon: { color: textColor, fontFamily: FONT.regular, marginLeft: 1, marginRight: 8 },
      ordered_list_icon: { color: textColor, fontFamily: FONT.regular, marginLeft: 1, marginRight: 8 },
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
      fence: { borderColor: border, borderRadius: 12, marginVertical: 10 },
      fence_header: {
        backgroundColor: mutedSurface,
        borderBottomColor: border,
        paddingHorizontal: 14,
        paddingVertical: 7,
      },
      fence_language_label: { color: textColor, fontFamily: monoFont, fontSize: 12 },
      // the copy button on the right of each code block's header, opposite the language name
      fence_copy_button: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
      fence_copy_text: { color: textColor, fontFamily: FONT.medium, fontSize: 12 },
      fence_code: { backgroundColor: codeSurface, paddingHorizontal: 14, paddingVertical: 12 },
      // plain code text (titles, values, strings in HTML) gets no colour from the highlighter, so give it the
      // theme's normal text colour; otherwise it falls back to black and vanishes on the dark code block
      fence_token: { fontFamily: monoFont, fontSize: 13, lineHeight: 21, color: dark ? '#ABB2BF' : '#383A42' },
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
      // every code block gets a copy button that copies just its code
      onCopyCode={(code) => void Clipboard.setStringAsync(code)}
      onLinkPress={confirmLink}
      allowedImageHandlers={[]}
      defaultImageHandler={null}>
      {content}
    </Markdown>
  );
}
