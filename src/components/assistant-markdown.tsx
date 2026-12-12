import Markdown, { type MarkdownStyleMap, type RenderRules } from '@ronradtke/react-native-markdown-display';
import * as Linking from 'expo-linking';
import { useMemo } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, type TextProps, type TextStyle } from 'react-native';
import { appAlert } from '@/components/app-dialog';
import { CodeBlock } from '@/components/chat/code-block';
import type { CitedSource } from '@/lib/jarvis-chat';
import { openWebPage } from '@/lib/open-web-page';
import { FONT, usePipColors } from '@/theme/pip';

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

const tableStyles = StyleSheet.create({
  scroll: { width: '100%', marginVertical: 6 },
  content: { minWidth: '100%' },
});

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
  const c = usePipColors();
  const cited = useMemo(() => new Map((sources ?? []).map((source) => [source.id, source])), [sources]);
  const text = useMemo(() => {
    const fixed = fixMarkerSpaces(content);
    return cited.size ? markCitations(fixed, new Set(cited.keys())) : fixed;
  }, [cited, content]);
  const rules = useMemo<RenderRules>(() => {
    const fill = c.field;
    const blocks: RenderRules = {
      // code blocks: Jarvis's own block, with the language and Copy in its header and Expand for long ones
      fence: (node) => {
        const language = typeof node.sourceInfo === 'string' ? (node.sourceInfo.trim().split(/\s+/)[0] ?? '') : '';
        const code = node.content.endsWith('\n') ? node.content.slice(0, -1) : node.content;
        return <CodeBlock key={node.key} code={code} language={language} />;
      },
      // tables take the reply's full width and scroll sideways when they are wider
      table: (node, children, _parent, styles) => (
        <ScrollView
          key={node.key}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={tableStyles.scroll}
          contentContainerStyle={tableStyles.content}>
          <View style={styles._VIEW_SAFE_table}>{children}</View>
        </ScrollView>
      ),
    };
    if (!cited.size) return blocks;
    return {
      ...blocks,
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
  }, [c.field, cited, textColor]);
  const markdownStyles = useMemo<MarkdownStyleMap>(() => {
    // the reply is Inter at 15 / 24; headings step up to 20 (H2) and 17 (H3) with room above them. Only the code inside
    // a code block is the code font (see CodeBlock).
    const body = { color: textColor, fontFamily: FONT.regular, fontSize: 15, lineHeight: 24 };

    return {
      body,
      text: body,
      textgroup: body,
      paragraph: { ...body, marginTop: 0, marginBottom: 12, flexWrap: 'wrap', width: '100%' },
      strong: { color: textColor, fontFamily: FONT.semibold },
      // the real italic face (fontStyle stays normal so the web doesn't slant it a second time)
      em: { color: textColor, fontFamily: FONT.italic, fontStyle: 'normal' },
      s: { color: textColor, textDecorationLine: 'line-through' },
      heading1: { color: textColor, fontSize: 22, lineHeight: 30, fontFamily: FONT.semibold, marginTop: 16, marginBottom: 8 },
      heading2: { color: textColor, fontSize: 20, lineHeight: 28, fontFamily: FONT.semibold, marginTop: 16, marginBottom: 8 },
      heading3: { color: textColor, fontSize: 17, lineHeight: 25, fontFamily: FONT.semibold, marginTop: 16, marginBottom: 8 },
      heading4: { color: textColor, fontSize: 16, lineHeight: 24, fontFamily: FONT.semibold, marginTop: 12, marginBottom: 6 },
      heading5: { color: textColor, fontSize: 15, lineHeight: 23, fontFamily: FONT.semibold, marginTop: 12, marginBottom: 6 },
      heading6: { color: textColor, fontSize: 14, lineHeight: 22, fontFamily: FONT.semibold, marginTop: 12, marginBottom: 6 },
      link: { color: accent, fontFamily: FONT.regular, textDecorationLine: 'underline' },
      blockquote: {
        backgroundColor: 'transparent',
        borderColor: c.fieldRim,
        borderLeftWidth: 3,
        marginLeft: 0,
        marginVertical: 6,
        paddingLeft: 12,
        paddingVertical: 2,
      },
      // the marker and its gap make a 20-point indent
      bullet_list_icon: { color: textColor, fontFamily: FONT.regular, fontSize: 15, lineHeight: 24, marginLeft: 4, marginRight: 9 },
      ordered_list_icon: { color: textColor, fontFamily: FONT.regular, fontSize: 15, lineHeight: 24, marginLeft: 2, marginRight: 7 },
      list_item: { marginBottom: 5 },
      code_inline: {
        color: textColor,
        backgroundColor: c.field,
        borderColor: border,
        borderRadius: 5,
        borderWidth: 0,
        fontFamily: FONT.regular,
        fontSize: 13.5,
        paddingHorizontal: 5,
        paddingVertical: 1,
      },
      // indented code (no fence): the same look as a code block, without its header
      code_block: {
        color: textColor,
        backgroundColor: c.fieldFocus,
        borderColor: border,
        borderWidth: 1,
        borderRadius: 12,
        fontFamily: FONT.code,
        fontSize: 13,
        lineHeight: 20,
        padding: 14,
        marginVertical: 6,
      },
      hr: { backgroundColor: border, height: 1, marginVertical: 12 },
      table: { borderColor: border, borderWidth: 1, borderRadius: 10, overflow: 'hidden', minWidth: '100%' },
      thead: { backgroundColor: c.field },
      tr: { borderColor: border, flexDirection: 'row' },
      th: { flex: 1, padding: 8, minWidth: 96 },
      td: { flex: 1, padding: 8, minWidth: 96 },
      bullet_list: { marginBottom: 12 },
      ordered_list: { marginBottom: 12 },
    };
  }, [accent, border, c.field, c.fieldFocus, c.fieldRim, textColor]);

  return (
    <Markdown
      style={markdownStyles}
      colorScheme={dark ? 'dark' : 'light'}
      onLinkPress={confirmLink}
      rules={rules}
      allowedImageHandlers={[]}
      defaultImageHandler={null}>
      {text}
    </Markdown>
  );
}
