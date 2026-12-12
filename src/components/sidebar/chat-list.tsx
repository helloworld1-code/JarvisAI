import { Search } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { ChatBubbleIcon } from '@/components/ui/chat-bubble-icon';
import type { Workspace } from '@/lib/chat-history';
import { FONT, usePipColors } from '@/theme/pip';

import { ChatRow } from './chat-row';
import { SidebarSectionLabel } from './sidebar-section-label';

export type SidebarChat = { id: string; title: string; mode?: Workspace; projectId?: string | null; updatedAt?: string };

/** How many chats Recents shows before "See all" */
const RECENT_LIMIT = 8;
const DAY = 24 * 60 * 60 * 1000;

/** Splits chats (newest first) into Today, Yesterday, Previous 7 days, Previous 30 days and Older */
export function groupByDate<T extends { updatedAt?: string }>(items: T[]): { label: string; items: T[] }[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const time = item.updatedAt ? Date.parse(item.updatedAt) : Date.now();
    const label =
      time >= today
        ? 'Today'
        : time >= today - DAY
          ? 'Yesterday'
          : time >= today - 7 * DAY
            ? 'Previous 7 days'
            : time >= today - 30 * DAY
              ? 'Previous 30 days'
              : 'Older';
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

type Props = {
  /** the section's heading ("Recents", "In this project") */
  label: string;
  /** the chats to list, newest first (already narrowed by the search) */
  chats: SidebarChat[];
  /** what is being searched for ('' when nothing is) */
  query: string;
  /** how many chats there are before the search, for "All chats · 24" */
  total: number;
  activeId: string | null;
  menuOpenId: string | null;
  showAll: boolean;
  onToggleShowAll: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onOpen: (chat: SidebarChat) => void;
  onMenu: (chat: SidebarChat) => void;
};

/** Recents: a heading that folds, then the chats under day headings; search results replace them while you search */
export function ChatList({
  label,
  chats,
  query,
  total,
  activeId,
  menuOpenId,
  showAll,
  onToggleShowAll,
  collapsed,
  onToggleCollapsed,
  onOpen,
  onMenu,
}: Props) {
  const c = usePipColors();
  const searching = query.length > 0;
  const folded = collapsed && !searching;
  const shown = showAll || searching ? chats : chats.slice(0, RECENT_LIMIT);

  return (
    <View>
      <SidebarSectionLabel
        label={searching ? `Results · ${chats.length}` : showAll ? `${label} · ${total}` : label}
        collapsed={searching ? undefined : collapsed}
        onToggle={searching ? undefined : onToggleCollapsed}
        action={
          !searching && !folded && (showAll || chats.length > RECENT_LIMIT)
            ? { label: showAll ? 'Show less' : 'See all', onPress: onToggleShowAll }
            : undefined
        }
      />
      {folded ? null : chats.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: c.field }]}>
            {searching ? <Search size={18} color={c.muted} strokeWidth={1.75} /> : <ChatBubbleIcon color={c.muted} size={18} />}
          </View>
          <Text style={[styles.emptyTitle, { color: c.ink }]}>{searching ? 'No chats match' : 'No conversations yet'}</Text>
          <Text style={[styles.emptyText, { color: c.muted }]}>
            {searching ? 'Try another word from the chat’s title.' : 'Your recent chats will appear here.'}
          </Text>
        </View>
      ) : (
        groupByDate(shown).map((group) => (
          <View key={group.label}>
            <SidebarSectionLabel label={group.label} sub />
            <View role="list" style={styles.list}>
              {group.items.map((chat) => (
                <ChatRow
                  key={chat.id}
                  title={chat.title}
                  code={chat.mode === 'code'}
                  active={chat.id === activeId}
                  menuOpen={chat.id === menuOpenId}
                  onOpen={() => onOpen(chat)}
                  onMenu={() => onMenu(chat)}
                />
              ))}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  empty: { alignItems: 'center', paddingHorizontal: 12, paddingTop: 20, paddingBottom: 16 },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  emptyTitle: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  emptyText: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 4 },
});
