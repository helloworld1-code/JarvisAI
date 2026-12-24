import { Search } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';

import { useAfterClose } from '@/hooks/use-after-close';
import { FONT, usePipColors } from '@/theme/pip';

import { CommandMenu, type CommandItem } from './command-menu';
import { ComposerPopover } from './composer-popover';

/**
 * The "/" commands on a phone: a bottom sheet with a search field over the grouped list, opened from [+] → Commands
 * or by /help. Picking a command closes the sheet and runs it.
 */
export function CommandSheet({
  visible,
  onClose,
  itemsFor,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  /** the commands matching a search ("" for all of them, grouped) */
  itemsFor: (query: string) => CommandItem[];
  onPick: (item: CommandItem) => void;
}) {
  const c = usePipColors();
  const [query, setQuery] = useState('');
  // a sheet comes up from the bottom of the window, so it lines up with nothing
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const items = itemsFor(query.trim().replace(/^\//, ''));
  const close = () => {
    setQuery('');
    onClose();
  };
  const { run, onDismissed } = useAfterClose(close);
  return (
    <ComposerPopover visible={visible} onClose={close} label="Commands" anchorRef={anchorRef} sheet size="large" onDismissed={onDismissed}>
      <View style={[styles.search, { backgroundColor: c.field }]}>
        <Search size={18} color={c.muted} strokeWidth={1.75} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search commands"
          placeholderTextColor={c.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          aria-label="Search commands"
          style={[styles.input, { color: c.ink }, Platform.OS === 'web' && styles.webInput]}
        />
      </View>
      <CommandMenu
        items={items}
        activeIndex={-1}
        grouped={!query.trim()}
        layout="sheet"
        emptyText="No command found"
        onPick={(index) => {
          const item = items[index];
          if (!item || item.disabledReason) return;
          run(() => onPick(item));
        }}
      />
    </ComposerPopover>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    marginTop: 2,
    marginBottom: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  input: { flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 15, lineHeight: 20, paddingVertical: 10 },
  webInput: { outlineStyle: 'none' } as object,
});
