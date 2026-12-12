import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import type { Command, CommandGroup as Group } from '@/lib/commands';
import { FONT, usePipColors } from '@/theme/pip';

/** One row of the "/" menu: the command, the letters that matched what you typed, and why it's off (if it is) */
export type CommandItem = { command: Command; positions: number[]; disabledReason?: string };

/** The id of the list and of each row, for aria-controls and aria-activedescendant on the message box (web) */
export const COMMAND_LIST_ID = 'jarvis-command-list';
export const commandOptionId = (name: string) => `jarvis-command-${name}`;

const ROW = { popover: 40, sheet: 48 } as const;
const VISIBLE_ROWS = 8;

/**
 * The "/" command menu's list: the commands that match what you typed, grouped (Chat, Code, Conversation, App) while
 * nothing follows the "/", best match first once you type. ↑/↓ move the highlight (handled by the message box, which
 * keeps focus), Enter or Tab picks it, a click or tap picks a row. A listbox for screen readers.
 */
export function CommandMenu({
  items,
  activeIndex,
  grouped,
  layout,
  emptyText,
  onPick,
  onHover,
}: {
  items: CommandItem[];
  activeIndex: number;
  grouped: boolean;
  layout: 'popover' | 'sheet';
  emptyText: string;
  onPick: (index: number) => void;
  onHover?: (index: number) => void;
}) {
  const c = usePipColors();
  const active = items[activeIndex];

  // web: the highlighted row stays in view as ↑/↓ move past the edge of the list
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !active) return;
    (document.getElementById(commandOptionId(active.command.name)) as { scrollIntoView?: (options: object) => void } | null)?.scrollIntoView?.({
      block: 'nearest',
    });
  }, [active]);

  if (!items.length) {
    return (
      <View style={styles.empty} role="status" aria-live="polite">
        <Text style={[styles.emptyText, { color: c.muted }]}>{emptyText}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      id={COMMAND_LIST_ID}
      role={'listbox' as 'list'}
      aria-label="Commands"
      keyboardShouldPersistTaps="always"
      style={layout === 'popover' ? { maxHeight: ROW.popover * VISIBLE_ROWS + 16 } : null}
      contentContainerStyle={styles.list}>
      {items.map((item, index) => {
        const newGroup = grouped && item.command.group !== items[index - 1]?.command.group;
        return (
          <View key={item.command.name}>
            {newGroup ? <CommandGroup title={item.command.group} first={index === 0} /> : null}
            <CommandRow
              item={item}
              active={index === activeIndex}
              height={ROW[layout]}
              onPress={() => onPick(index)}
              onHover={onHover ? () => onHover(index) : undefined}
            />
          </View>
        );
      })}
    </ScrollView>
  );
}

/** A group's small heading in the menu ("Code") */
export function CommandGroup({ title, first }: { title: Group; first: boolean }) {
  const c = usePipColors();
  return (
    <View role="presentation" style={[styles.group, !first && styles.groupGap]}>
      <Text style={[styles.groupTitle, { color: c.muted }]}>{title}</Text>
    </View>
  );
}

/** One command: "/rename <title>" with its description, the typed letters in bold, highlighted while chosen */
export function CommandRow({
  item,
  active,
  height,
  onPress,
  onHover,
}: {
  item: CommandItem;
  active: boolean;
  height: number;
  onPress: () => void;
  onHover?: () => void;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const { command, positions, disabledReason } = item;
  const disabled = !!disabledReason;
  const matched = new Set(positions);
  const label = `/${command.name}${command.args ? ` ${command.args}` : ''}`;
  return (
    <Pressable
      id={commandOptionId(command.name)}
      role="option"
      aria-selected={active}
      aria-disabled={disabled || undefined}
      aria-label={`${label}, ${disabledReason ?? command.description}`}
      // the message box keeps keyboard focus on the web: the rows are picked with ↑/↓ and Enter there
      focusable={Platform.OS !== 'web'}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => {
        setHovered(true);
        onHover?.();
      }}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.row,
        { minHeight: height },
        (active || ((hovered || pressed) && !disabled)) && { backgroundColor: c.field },
        disabled && styles.disabled,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
        /
        {[...command.name].map((letter, index) => (
          <Text key={index} style={matched.has(index) ? styles.matched : null}>
            {letter}
          </Text>
        ))}
        {command.args ? <Text style={{ color: c.muted }}>{` ${command.args}`}</Text> : null}
      </Text>
      <Text numberOfLines={1} style={[styles.description, { color: c.muted }]}>
        {disabledReason ?? command.description}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: 2 },
  group: { paddingHorizontal: 10, paddingTop: 4, paddingBottom: 2, minHeight: 24, justifyContent: 'center' },
  groupGap: { marginTop: 4 },
  groupTitle: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderCurve: 'continuous',
  },
  name: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 20, flexShrink: 0, maxWidth: '55%' },
  matched: { fontFamily: FONT.bold },
  description: { flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  disabled: { opacity: 0.45 },
  empty: { paddingHorizontal: 10, paddingVertical: 12 },
  emptyText: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
});
