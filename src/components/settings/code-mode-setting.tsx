import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { CODE_MODES, saveCodeMode, savedCodeMode, type CodeMode } from '@/lib/code/task';
import { FONT, usePipColors } from '@/theme/pip';

import { SettingsBlock, SettingsNote } from './settings-section';

/**
 * Jarvis Code → the permission mode a session starts in (Shift+Tab still switches it in the message box). One row per
 * mode in CODE_MODES, so a mode added there shows up here on its own.
 */
export function CodeModeSetting() {
  const [mode, setMode] = useState<CodeMode>(savedCodeMode);
  return (
    <SettingsBlock>
      <View role="radiogroup" aria-label="Permission mode" style={styles.list}>
        {CODE_MODES.map((option) => (
          <ModeOption
            key={option.id}
            label={option.label}
            detail={option.detail}
            selected={mode === option.id}
            onPress={() => {
              setMode(option.id);
              saveCodeMode(option.id);
            }}
          />
        ))}
      </View>
      <SettingsNote>Kept in this browser. Project folders open in Chrome or Edge on a computer, or in the desktop app.</SettingsNote>
    </SettingsBlock>
  );
}

function ModeOption({ label, detail, selected, onPress }: { label: string; detail: string; selected: boolean; onPress: () => void }) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      aria-label={`${label}. ${detail}`}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.option,
        { borderColor: selected ? c.ink : c.fieldRim, backgroundColor: selected || hovered || pressed ? c.field : 'transparent' },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <View style={[styles.radio, { borderColor: selected ? c.ink : c.faint }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: c.ink }]} /> : null}
      </View>
      <View style={styles.copy}>
        <Text style={[styles.label, { color: c.ink }]}>{label}</Text>
        <Text style={[styles.detail, { color: c.muted }]}>{detail}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    borderCurve: 'continuous',
    padding: 12,
    minHeight: 44,
  },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontFamily: FONT.medium, fontSize: 15, lineHeight: 20 },
  detail: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
});
