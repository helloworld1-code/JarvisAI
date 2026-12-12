import Markdown, { type MarkdownStyleMap, type RenderRules } from '@ronradtke/react-native-markdown-display';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useMemo } from 'react';
import { Platform, StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { appAlert } from '@/components/app-dialog';
import type { CitedSource } from '@/lib/jarvis-chat';
import { openWebPage } from '@/lib/open-web-page';
import { FONT } from '@/theme/pip';

type AssistantMarkdownProps = {
  content: string;
  dark: boolean;
  textColor: string;
  accent: string;
  border: string;
  /** the pages the reply cites: its [n] marks become links to them */
  sources?: CitedSource[];
};

/** A citation as the text rule finds it: ⟦n⟧ (see markCitations) */
const CITATION = /\u27e6(\d{1,2})\u27e7/;
const CITATIONS = /\u27e6(\d{1,2})\u27e7/g;

/** Each line of the Markdown outside fenced code blocks, through `change`; the code blocks stay as they are */
function mapProseLines(content: string, change: (line: string) => string) {
  let fence: string | null = null;
  return content
    .split('\n')
    .map((line) => {
      const opener = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (fence) {
        if (opener && opener[0] === fence[0] && opener.length >= fence.length) fence = null;
        return line;
      }
      if (opener) {
        fence = opener;
        return line;
      }
      return change(line);
    })
    .join('\n');
}

/** A list or heading marker followed by a no-break or thin space instead of an ordinary one ("-\u202fItem") */
const MARKER_ODD_SPACE = /^(\s*(?:[-*+]|\d{1,9}[.)]|#{1,6}))[\u00a0\u2007\u2009\u202f](?=\S)/;

/**
 * Some models write a no-break space after a list or heading marker ("-\u202fDecember 2017"). Markdown only counts
 * the marker with an ordinary space after it, so the line would show as text with a dash: the space becomes an
 * ordinary one, outside code.
 */
function fixMarkerSpaces(content: string) {
  return mapProseLines(content, (line) => line.replace(MARKER_ODD_SPACE, '$1 '));
}

/**
 * The reply's [n] marks for pages it cites become ⟦n⟧ before the Markdown is read, so the text rule can draw them as
 * links. Code blocks and inline code are left alone, and so is "\[n\]": the server escapes numbers in brackets that
 * aren't citations that way.
 */
function markCitations(content: string, ids: Set<number>) {
  return mapProseLines(content, (line) =>
    line
      .split(/(`+[^`]*`+)/)
      .map((part, index) =>
        index % 2
          ? part
          : part.replace(/(\\)?\[(\d{1,2})\](?!\()/g, (whole, escaped: string | undefined, number: string) =>
              !escaped && ids.has(Number(number)) ? `\u27e6${Number(number)}\u27e7` : whole,
            ),
      )
      .join(''),
  );
}

/**
 * One citation: a small number that opens the exact page it cites. On the web it's a real link (a new tab, so the chat
 * stays open); on phones it opens the in-app browser.
 */
function CitationLink({ source, color, fill }: { source: CitedSource; color: string; fill: string }) {
  const link: TextProps =
    Platform.OS === 'web'
      ? ({ href: source.url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as TextProps)
      : { onPress: () => openWebPage(source.url) };
  return (
    <Text
      {...link}
      accessibilityRole="link"
      accessibilityLabel={`Open source ${source.id}, ${source.publisher}`}
      style={[citationStyles.chip, { color, backgroundColor: fill }, Platform.OS === 'web' ? citationStyles.webChip : null]}>
      {Platform.OS === 'web' ? String(source.id) : `\u2009${source.id}\u2009`}
    </Text>
  );
}

const citationStyles = StyleSheet.create({
  chip: { fontFamily: FONT.medium, fontSize: 11.5, textDecorationLine: 'none' },
  webChip: { borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, marginHorizontal: 1 } as TextStyle,
});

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

export function AssistantMarkdown({ content, dark, textColor, accent, border, sources }: AssistantMarkdownProps) {
  const cited = useMemo(() => new Map((sources ?? []).map((source) => [source.id, source])), [sources]);
  const text = useMemo(() => {
    const fixed = fixMarkerSpaces(content);
    return cited.size ? markCitations(fixed, new Set(cited.keys())) : fixed;
  }, [cited, content]);
  const rules = useMemo<RenderRules | null>(() => {
    if (!cited.size) return null;
    const fill = dark ? 'rgba(255,255,255,0.09)' : 'rgba(30,28,25,0.07)';
    return {
      text: (node, _children, _parent, styles, inheritedStyles = {}) => {
        const style = [StyleSheet.flatten(inheritedStyles as TextStyle), styles.text];
        const value = node.content;
        if (!CITATION.test(value)) {
          return (
            <Text key={node.key} style={style}>
              {value}
            </Text>
          );
        }
        const parts = value.split(CITATIONS);
        return (
          <Text key={node.key} style={style}>
            {parts.map((part, index) => {
              if (index % 2 === 0) return part;
              const source = cited.get(Number(part));
              return source ? <CitationLink key={index} source={source} color={textColor} fill={fill} /> : `[${part}]`;
            })}
          </Text>
        );
      },
    };
  }, [cited, dark, textColor]);
  const markdownStyles = useMemo<MarkdownStyleMap>(() => {
    const mutedSurface = dark ? '#20232D' : '#EEF1F7';
    const codeSurface = dark ? '#15171E' : '#F6F7FA';
    // Jarvis's replies use the app's own type: Inter for text, Geist Mono for code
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
      // the dark colour is on the whole block: the code itself sits in a sideways scroller that is only as wide as its
      // longest line, so colouring just that left a narrow dark strip inside a wider box
      fence: { borderColor: border, borderRadius: 12, marginVertical: 10, backgroundColor: codeSurface, overflow: 'hidden' },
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
      rules={rules}
      allowedImageHandlers={[]}
      defaultImageHandler={null}>
      {text}
    </Markdown>
  );
}
