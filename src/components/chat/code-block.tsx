import * as Clipboard from 'expo-clipboard';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react-native';
import { Highlight, themes } from 'prism-react-renderer';
import { memo, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { FONT, usePipColors, useStableColorScheme } from '@/theme/pip';

/** a block taller than this many lines shows its first lines and an Expand button */
const LINES_SHOWN = 20;
const LINE_HEIGHT = 20;
const PADDING = 14;

/**
 * A fenced code block in a reply: a header with the language and Copy, then the code in the code font, highlighted,
 * never wrapped (it scrolls sideways). A long block is cut to its first lines with Expand; expanding grows the block
 * downwards, so the view never jumps.
 */
export const CodeBlock = memo(function CodeBlock({ code, language }: { code: string; language: string }) {
  const c = usePipColors();
  const dark = useStableColorScheme() === 'dark';
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  const lineCount = code.split('\n').length;
  const long = lineCount > LINES_SHOWN;
  const copy = () => {
    void Clipboard.setStringAsync(code);
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <View style={[styles.block, { borderColor: c.rim, backgroundColor: c.fieldFocus }]}>
      <View style={[styles.header, { backgroundColor: c.field, borderBottomColor: c.rim }]}>
        <Text numberOfLines={1} style={[styles.language, { color: c.muted }]}>
          {language || 'Code'}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          icon={copied ? Check : Copy}
          label={copied ? 'Copied' : 'Copy'}
          accessibilityLabel={copied ? 'Copied' : `Copy the ${language || 'code'}`}
          onPress={copy}
        />
      </View>
      <View style={long && !expanded ? { maxHeight: LINES_SHOWN * LINE_HEIGHT + PADDING * 2, overflow: 'hidden' } : null}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroller}>
          <Highlight theme={dark ? themes.oneDark : themes.oneLight} code={code} language={language || 'text'}>
            {({ tokens, getTokenProps }) => (
              <View style={styles.code}>
                {tokens.map((line, lineIndex) => (
                  <View key={lineIndex} style={styles.line}>
                    {line
                      .filter((token) => !token.empty)
                      .map((token, tokenIndex) => {
                        const props = getTokenProps({ token });
                        const color = props.style?.color;
                        return (
                          <Text
                            key={tokenIndex}
                            selectable
                            style={[
                              styles.token,
                              // plain text gets the theme's ink, so it never falls back to black on a dark block
                              { color: color != null ? String(color) : c.ink },
                              props.style?.fontStyle === 'italic' ? styles.italic : null,
                            ]}>
                            {props.children}
                          </Text>
                        );
                      })}
                  </View>
                ))}
              </View>
            )}
          </Highlight>
        </ScrollView>
      </View>
      {long ? (
        <View style={[styles.footer, { borderTopColor: c.rim }]}>
          <Button
            size="sm"
            variant="ghost"
            icon={expanded ? ChevronUp : ChevronDown}
            label={expanded ? 'Collapse' : `Expand all ${lineCount} lines`}
            onPress={() => setExpanded(!expanded)}
          />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  block: { width: '100%', borderWidth: 1, borderRadius: 12, borderCurve: 'continuous', overflow: 'hidden', marginVertical: 6 },
  header: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  language: { flexShrink: 1, fontFamily: FONT.medium, fontSize: 12 },
  scroller: { minWidth: '100%' },
  code: { paddingHorizontal: PADDING, paddingVertical: PADDING },
  line: { flexDirection: 'row', minHeight: LINE_HEIGHT },
  token: { fontFamily: FONT.code, fontSize: 13, lineHeight: LINE_HEIGHT },
  italic: { fontStyle: 'italic' },
  footer: { alignItems: 'flex-start', paddingHorizontal: 6, paddingVertical: 3, borderTopWidth: StyleSheet.hairlineWidth },
});
