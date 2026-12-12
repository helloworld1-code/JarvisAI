import { Image } from 'expo-image';
import { FileText, X } from 'lucide-react-native';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { ChatAttachment } from '@/lib/jarvis-chat';
import { FONT, usePipColors } from '@/theme/pip';

/** "MD · 2,431 characters": the file's type from its name, and how long it is */
function fileMeta(attachment: Extract<ChatAttachment, { kind: 'text' }>) {
  const extension = attachment.name.includes('.') ? attachment.name.split('.').pop()!.toUpperCase() : 'Text';
  return `${extension} · ${attachment.text.length.toLocaleString()} characters`;
}

/**
 * What's attached to the message you're writing, in a row along the top of the message box: photos as 64-point
 * squares, files as cards with their name, type and length. Each has a ✕ to take it off again.
 */
export function AttachmentTray({ attachments, onRemove }: { attachments: ChatAttachment[]; onRemove: (index: number) => void }) {
  const c = usePipColors();
  if (!attachments.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.tray}>
      {attachments.map((attachment, index) => (
        <View key={`${attachment.name}-${index}`} style={styles.item}>
          {attachment.kind === 'image' ? (
            <Image
              source={{ uri: attachment.uri }}
              contentFit="cover"
              accessibilityLabel={`Attached photo ${attachment.name}`}
              style={[styles.image, { backgroundColor: c.field }]}
            />
          ) : (
            <View style={[styles.file, { backgroundColor: c.field, borderColor: c.rim }]}>
              <FileText size={18} color={c.muted} strokeWidth={1.75} />
              <View style={styles.fileCopy}>
                <Text numberOfLines={1} style={[styles.fileName, { color: c.ink }]}>
                  {attachment.name}
                </Text>
                <Text numberOfLines={1} style={[styles.fileMeta, { color: c.muted }]}>
                  {fileMeta(attachment)}
                </Text>
              </View>
            </View>
          )}
          <Pressable
            role="button"
            aria-label={`Remove ${attachment.name}`}
            hitSlop={Platform.OS === 'web' ? 6 : 12}
            onPress={() => onRemove(index)}
            style={({ pressed }) => [styles.remove, { backgroundColor: c.card, borderColor: c.rim }, pressed && styles.pressed]}>
            <X size={12} color={c.ink} strokeWidth={2} />
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tray: { flexGrow: 0 },
  // room above and to the right for each item's ✕, which sits over its corner
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6, paddingRight: 8, paddingBottom: 6 },
  item: { position: 'relative' },
  image: { width: 64, height: 64, borderRadius: 10 },
  file: { width: 184, height: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  fileCopy: { flex: 1, minWidth: 0, gap: 2 },
  fileName: { fontFamily: FONT.medium, fontSize: 13 },
  fileMeta: { fontFamily: FONT.regular, fontSize: 12 },
  remove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
});
