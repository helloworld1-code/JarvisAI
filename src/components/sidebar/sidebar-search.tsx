import { Search, X } from 'lucide-react-native';
import { type ComponentRef, type RefObject } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

import { useRowHeight } from './sidebar-metrics';

/** The chat search box under the Search row (opened by it, or Cmd/Ctrl+K on the web): narrows the list by title */
export function SidebarSearch({
  value,
  onChange,
  inputRef,
}: {
  value: string;
  onChange: (text: string) => void;
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
}) {
  const c = usePipColors();
  const height = useRowHeight();
  return (
    <View style={[styles.box, { minHeight: height, backgroundColor: c.field }]}>
      <Search size={16} color={c.muted} strokeWidth={1.75} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChange}
        placeholder="Search chats"
        placeholderTextColor={c.placeholder}
        accessibilityLabel="Search chats"
        returnKeyType="search"
        autoFocus
        style={[styles.input, { minHeight: height, color: c.ink }]}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChange('')} style={styles.clear}>
          <X size={14} color={c.muted} strokeWidth={1.75} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 8, borderCurve: 'continuous', paddingHorizontal: 11, marginTop: 6 },
  input: { flex: 1, minWidth: 0, paddingVertical: 6, fontFamily: FONT.regular, fontSize: 14, outlineWidth: 0 },
  clear: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
});
