import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MAX_PROJECT_INSTRUCTIONS_LENGTH, MAX_PROJECT_NAME_LENGTH } from '@/lib/chat-projects';
import { FONT } from '@/theme/pip';

export type ProjectDraft = { id: string | null; name: string; instructions: string };

type ProjectEditorSheetProps = {
  draft: ProjectDraft;
  accent: string;
  colors: { background: string; surface: string; primaryText: string; secondaryText: string; tertiaryText: string; border: string };
  onSave: (name: string, instructions: string) => void;
  onClose: () => void;
};

/** Create or edit a project. Mount it with a `key` per draft so its fields start fresh. */
export function ProjectEditorSheet({ draft, accent, colors, onSave, onClose }: ProjectEditorSheetProps) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(draft.name);
  const [instructions, setInstructions] = useState(draft.instructions);
  const canSave = name.trim().length > 0;
  const fieldStyle = [styles.field, { color: colors.primaryText, backgroundColor: colors.surface, borderColor: colors.border }];

  const save = () => {
    if (!canSave) return;
    onSave(name, instructions);
  };

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.sheet, { backgroundColor: colors.background }]}
        behavior="padding">
        <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 14 : insets.top + 10, borderBottomColor: colors.border }]}>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose}>
            <Text style={[styles.headerAction, { color: colors.secondaryText }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.title, { color: colors.primaryText }]}>{draft.id ? 'Edit project' : 'New project'}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
            disabled={!canSave}
            hitSlop={10}
            onPress={save}>
            <Text style={[styles.headerAction, styles.saveAction, { color: accent, opacity: canSave ? 1 : 0.4 }]}>Save</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled">
          <Text style={[styles.label, { color: colors.secondaryText }]}>NAME</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Thesis research"
            placeholderTextColor={colors.tertiaryText}
            maxLength={MAX_PROJECT_NAME_LENGTH}
            autoFocus={!draft.id}
            returnKeyType="next"
            style={fieldStyle}
            accessibilityLabel="Project name"
          />

          <Text style={[styles.label, { color: colors.secondaryText }]}>INSTRUCTIONS</Text>
          <TextInput
            value={instructions}
            onChangeText={setInstructions}
            placeholder="How should Jarvis respond in this project? For example: “I’m studying for my nursing boards. Explain simply and quiz me at the end.”"
            placeholderTextColor={colors.tertiaryText}
            maxLength={MAX_PROJECT_INSTRUCTIONS_LENGTH}
            multiline
            textAlignVertical="top"
            style={[fieldStyle, styles.instructions]}
            accessibilityLabel="Project instructions"
          />
          <Text style={[styles.hint, { color: colors.tertiaryText }]}>
            Jarvis follows these in every chat in this project. {instructions.length}/{MAX_PROJECT_INSTRUCTIONS_LENGTH}
          </Text>
          <Text style={[styles.hint, { color: colors.tertiaryText }]}>
            Projects and their chats are saved to your account and appear on all your devices.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  headerAction: { fontFamily: FONT.regular, fontSize: 16 },
  saveAction: { fontFamily: FONT.semibold },
  body: { padding: 20, gap: 8 },
  label: { fontFamily: FONT.semibold, fontSize: 11, letterSpacing: 0.6, marginTop: 10 },
  field: {
    fontFamily: FONT.regular,
    minHeight: 50,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  instructions: { minHeight: 180 },
  hint: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17 },
});
