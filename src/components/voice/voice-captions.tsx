import { StyleSheet, Text, View } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

type VoiceCaptionsProps = {
  /** what you said (muted) */
  heard?: string;
  /** what Jarvis is saying (primary) */
  reply?: string;
  /** an error to show in place of the reply */
  error?: string | null;
};

/** Live captions under Pip: your last turn in muted text, Jarvis's reply in the main ink, at most 4 lines each */
export function VoiceCaptions({ heard, reply, error }: VoiceCaptionsProps) {
  const c = usePipColors();
  if (!heard && !reply && !error) return null;
  return (
    <View style={styles.wrap}>
      {heard ? (
        <Text numberOfLines={reply ? 2 : 4} style={[styles.line, styles.heard, { color: c.muted }]}>
          {`“${heard}”`}
        </Text>
      ) : null}
      {error ? (
        <Text numberOfLines={4} style={[styles.line, { color: c.error }]}>
          {error}
        </Text>
      ) : reply ? (
        <Text numberOfLines={4} style={[styles.line, { color: c.ink }]}>
          {reply}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', alignItems: 'center', gap: 8 },
  line: { fontFamily: FONT.regular, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  heard: { fontSize: 16, lineHeight: 22 },
});
