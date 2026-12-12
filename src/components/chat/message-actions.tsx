import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { ReplyActionButton } from '@/components/chat/reply-action-button';
import { ReplyIcon } from '@/components/chat/reply-icons';
import { usePipColors } from '@/theme/pip';

/**
 * The row of small buttons under a reply: Copy, Save to Library (saved chats only), Share, Branch and Search the web.
 * With a mouse on desktop it shows when you point at the reply, and always on the latest one; on touch screens it
 * always shows. A hidden row keeps its place, so pointing at a reply never moves the thread.
 */
export function MessageActions({
  hidden,
  copied,
  onCopy,
  saved,
  onToggleSaved,
  onShare,
  onBranch,
  onSearchWeb,
}: {
  hidden: boolean;
  copied: boolean;
  onCopy: () => void;
  /** whether the reply is in the Library; left out where it can't be saved (temporary chats) */
  saved?: boolean;
  onToggleSaved?: () => void;
  onShare: () => void;
  onBranch: () => void;
  onSearchWeb: () => void;
}) {
  const c = usePipColors();
  // web: a keyboard user tabbing into a hidden row sees it (focus events from its buttons bubble up to the row)
  const [focusWithin, setFocusWithin] = useState(false);
  const focusProps = Platform.OS === 'web' ? ({ onFocus: () => setFocusWithin(true), onBlur: () => setFocusWithin(false) } as object) : null;
  return (
    <View {...focusProps} style={[styles.row, hidden && !focusWithin && styles.hidden]}>
      <ReplyActionButton label={copied ? 'Copied' : 'Copy'} onPress={onCopy}>
        <ReplyIcon name={copied ? 'check' : 'copy'} size={16} color={copied ? c.ink : c.muted} />
      </ReplyActionButton>
      {onToggleSaved && saved !== undefined ? (
        <ReplyActionButton label={saved ? 'Remove from Library' : 'Save to Library'} selected={saved} onPress={onToggleSaved}>
          <ReplyIcon name={saved ? 'bookmarkFilled' : 'bookmark'} size={16} color={saved ? c.ink : c.muted} />
        </ReplyActionButton>
      ) : null}
      <ReplyActionButton label="Share" onPress={onShare}>
        <ReplyIcon name="share" size={16} color={c.muted} />
      </ReplyActionButton>
      <ReplyActionButton label="Branch into a new chat" onPress={onBranch}>
        <ReplyIcon name="branch" size={16} color={c.muted} />
      </ReplyActionButton>
      <ReplyActionButton label="Search the web" onPress={onSearchWeb}>
        <ReplyIcon name="globe" size={16} color={c.muted} />
      </ReplyActionButton>
    </View>
  );
}

const styles = StyleSheet.create({
  // 8 points under the reply (the reply's blocks are 12 apart; on phones the 44-point squares have 8 of room around
  // their 28-point circles); on the web the buttons sit 2 apart
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Platform.OS === 'web' ? 2 : 0,
    marginTop: Platform.OS === 'web' ? -4 : -12,
    marginLeft: Platform.OS === 'web' ? -6 : -8,
    zIndex: 2,
  },
  hidden: { opacity: 0 },
});
