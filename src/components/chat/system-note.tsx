import { StyleSheet, Text, View } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

/**
 * A short centered note in the thread with a thin line on either side ("Mode set to Plan", "Saved to Library"): what a
 * "/" command did. Read out politely by screen readers.
 */
export function SystemNote({ text }: { text: string }) {
  const c = usePipColors();
  return (
    <View style={styles.row} role="status" aria-live="polite">
      <View style={[styles.line, { backgroundColor: c.rim }]} />
      <Text style={[styles.text, { color: c.muted }]}>{text}</Text>
      <View style={[styles.line, { backgroundColor: c.rim }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  line: { flex: 1, height: StyleSheet.hairlineWidth, minWidth: 16 },
  text: { flexShrink: 1, fontFamily: FONT.regular, fontSize: 12, lineHeight: 18, textAlign: 'center' },
});
