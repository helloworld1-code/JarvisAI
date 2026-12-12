import { Image } from 'expo-image';
import { FileText, Image as ImageIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import type { ChatAttachment } from '@/lib/jarvis-chat';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * Your message in the thread: a bubble on the right (at most 80% of the column, 85% on phones) with its bottom-right
 * corner smaller, like a speech bubble's tail. Attachments sit above it, also on the right.
 */
export function UserMessage({ content, attachments, narrow }: { content: string; attachments?: ChatAttachment[]; narrow: boolean }) {
  const c = usePipColors();
  const width = narrow ? '85%' : '80%';
  return (
    <View style={styles.row}>
      {attachments?.length ? (
        <View style={[styles.attachments, { maxWidth: width }]}>
          {attachments.map((attachment, index) =>
            attachment.kind === 'image' && attachment.uri ? (
              <Image
                key={`attachment-${index}`}
                source={{ uri: attachment.uri }}
                contentFit="cover"
                style={[styles.image, { backgroundColor: c.field }]}
                accessibilityLabel={`Attached image ${attachment.name}`}
              />
            ) : (
              // files, and photos from synced chats (history keeps a photo's name, not the photo)
              <View key={`attachment-${index}`} style={[styles.file, { backgroundColor: c.card, borderColor: c.rim }]}>
                {attachment.kind === 'image' ? (
                  <ImageIcon size={16} color={c.muted} strokeWidth={1.75} />
                ) : (
                  <FileText size={16} color={c.muted} strokeWidth={1.75} />
                )}
                <Text numberOfLines={1} style={[styles.fileName, { color: c.ink }]}>
                  {attachment.name}
                </Text>
              </View>
            ),
          )}
        </View>
      ) : null}
      {content ? (
        <View
          style={[styles.bubble, { maxWidth: width, backgroundColor: c.field, borderColor: c.rim }]}>
          <Text selectable style={[styles.text, { color: c.ink }]}>
            {content}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { width: '100%', alignItems: 'flex-end', gap: 8 },
  attachments: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  image: { width: 160, height: 120, maxWidth: '100%', borderRadius: 12, borderCurve: 'continuous' },
  file: { maxWidth: 240, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1 },
  fileName: { flexShrink: 1, fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  bubble: {
    borderRadius: 18,
    borderBottomRightRadius: 5,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  text: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 23 },
});
