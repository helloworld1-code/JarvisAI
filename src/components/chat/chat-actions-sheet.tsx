import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type PressableStateCallbackType } from 'react-native';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { FONT, usePipColors } from '@/theme/pip';

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

export type ChatActionsTarget = {
  id: string;
  title: string;
  projectId: string | null;
  /** open straight on the rename box (a click on the chat's title in the wide window's title bar) */
  startAt?: 'rename';
};

type Props = {
  chat: ChatActionsTarget | null;
  projects: { id: string; name: string }[];
  onClose: () => void;
  onRename: (title: string) => void;
  onMove: (projectId: string | null) => void;
  onDelete: () => void;
  /** phones: a bottom sheet (drag down or tap the scrim to close) instead of a card in the middle */
  sheet?: boolean;
};

/**
 * The "⋯" menu of a chat (in the sidebar, and the chat's top bar on phones): Rename, Move to project, Delete. A card
 * in the middle on a computer, a bottom sheet on a phone. Rendered with key={chat.id} so each chat opens on the first
 * step with its own title in the rename box.
 */
export function ChatActionsSheet({ chat, projects, onClose, onRename, onMove, onDelete, sheet = false }: Props) {
  const c = usePipColors();
  const [step, setStep] = useState<'menu' | 'rename' | 'move'>(chat?.startAt ?? 'menu');
  const [title, setTitle] = useState(chat?.title ?? '');
  if (!chat) return null;

  const row = (label: string, onPress: () => void, options: { danger?: boolean; selected?: boolean; detail?: string } = {}) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected: options.selected }}
      onPress={onPress}
      style={(state) => [styles.row, hovered(state) && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
      <Text numberOfLines={1} style={[styles.rowText, { color: options.danger ? c.error : c.ink }]}>
        {label}
      </Text>
      {options.selected ? <Text style={[styles.rowDetail, { color: c.muted }]}>Current</Text> : null}
      {options.detail ? <Text style={[styles.rowDetail, { color: c.muted }]}>{options.detail}</Text> : null}
    </Pressable>
  );

  const saveTitle = () => {
    const next = title.trim();
    if (next && next !== chat.title) onRename(next);
    onClose();
  };

  const content = (
    <>
      <Text numberOfLines={1} style={[styles.heading, { color: c.muted }]}>
        {step === 'rename' ? 'Rename chat' : step === 'move' ? 'Move to project' : chat.title}
      </Text>

      {step === 'menu' ? (
        <>
          {row('Rename', () => setStep('rename'))}
          {row('Move to project', () => setStep('move'), { detail: projects.length === 0 ? 'No projects yet' : undefined })}
          {row('Delete', () => {
            onClose();
            onDelete();
          }, { danger: true })}
        </>
      ) : null}

      {step === 'rename' ? (
        <View style={styles.renameBox}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            autoFocus
            maxLength={200}
            accessibilityLabel="Chat name"
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={saveTitle}
            style={[styles.input, { color: c.ink, backgroundColor: c.field, borderColor: c.fieldRim }]}
          />
          <View style={styles.buttons}>
            <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
              <Text style={[styles.buttonText, { color: c.ink }]}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={saveTitle}
              style={({ pressed }) => [styles.button, { backgroundColor: c.button }, pressed && styles.pressed]}>
              <Text style={[styles.buttonText, { color: c.buttonText }]}>Save</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {step === 'move' ? (
        <ScrollView style={styles.moveList}>
          {row('No project', () => {
            if (chat.projectId !== null) onMove(null);
            onClose();
          }, { selected: chat.projectId === null })}
          {projects.map((project) =>
            row(project.name, () => {
              if (chat.projectId !== project.id) onMove(project.id);
              onClose();
            }, { selected: chat.projectId === project.id }),
          )}
        </ScrollView>
      ) : null}
    </>
  );

  if (sheet) {
    return (
      <BottomSheet
        visible
        onClose={onClose}
        label={step === 'rename' ? 'Rename chat' : step === 'move' ? 'Move to project' : `Chat actions: ${chat.title}`}
        size={step === 'move' ? 'medium' : 'small'}>
        {content}
      </BottomSheet>
    );
  }

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" style={[styles.scrim, { backgroundColor: c.scrim }]} onPress={onClose} />
      <View pointerEvents="box-none" style={styles.center}>
        <View
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow }]}>
          {content}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 14,
    borderWidth: 1,
    padding: 8,
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  heading: { fontFamily: FONT.medium, fontSize: 13, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 8 },
  rowText: { flex: 1, fontFamily: FONT.medium, fontSize: 15 },
  rowDetail: { fontFamily: FONT.regular, fontSize: 13 },
  renameBox: { padding: 8, gap: 12 },
  input: {
    fontFamily: FONT.regular,
    fontSize: 15,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    ...(Platform.OS === 'web' ? { outlineWidth: 0 } : null),
  },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { minHeight: 40, minWidth: 80, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: FONT.semibold, fontSize: 14 },
  moveList: { maxHeight: 320 },
  pressed: { opacity: 0.6 },
});
