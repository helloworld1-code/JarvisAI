import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { ABOUT_YOU_MAX, setPreference } from '@/lib/preferences';
import { FONT, usePipColors } from '@/theme/pip';

import { SettingsBlock, SettingsNote, useSettingsCompact } from './settings-section';

/** Jarvis Chat → About you: sent with every message so Jarvis can tailor replies; saved with an explicit Save */
export function AboutYou({ initial }: { initial: string }) {
  const c = usePipColors();
  const compact = useSettingsCompact();
  const [draft, setDraft] = useState(initial);
  const changed = draft.trim() !== initial.trim();
  return (
    <SettingsBlock>
      <SettingsNote>
        What Jarvis should know in every chat, such as your work, your level of experience or how you like answers. Sent with your messages to the AI
        service, in Jarvis Chat (and Jarvis Code when no folder is open). A project&apos;s instructions are added after this.
      </SettingsNote>
      <TextInput
        accessibilityLabel="About you"
        value={draft}
        onChangeText={setDraft}
        multiline
        maxLength={ABOUT_YOU_MAX}
        placeholder="For example: I'm a nursing student. Explain medical terms simply."
        placeholderTextColor={c.placeholder}
        style={[styles.input, { color: c.ink, backgroundColor: c.field, borderColor: c.fieldRim }]}
      />
      <View style={[styles.footer, compact && styles.footerStacked]}>
        <Text style={[styles.count, { color: c.muted }]}>{!changed && initial ? 'Saved' : `${draft.length} / ${ABOUT_YOU_MAX}`}</Text>
        <Button
          label="Save"
          variant="primary"
          size={compact ? 'lg' : 'md'}
          fullWidth={compact}
          disabled={!changed}
          onPress={() => setPreference('aboutYou', draft.trim())}
        />
      </View>
    </SettingsBlock>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 120,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FONT.regular,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  footerStacked: { flexDirection: 'column', alignItems: 'stretch' },
  count: { fontFamily: FONT.regular, fontSize: 13, fontVariant: ['tabular-nums'] },
});
