import { useRef } from 'react';
import { Platform } from 'react-native';
import { Bookmark, BookmarkCheck, Copy, GitBranch, Globe, Share } from 'lucide-react-native';

import { MenuActionRow, MenuLayoutProvider } from '@/components/composer/menu-rows';
import { BottomSheet } from '@/components/ui/bottom-sheet';

export type MessageSheetActions = {
  onCopy: () => void;
  /** whether the reply is in the Library; left out where it can't be saved (temporary chats) */
  saved?: boolean;
  onToggleSaved?: () => void;
  onShare: () => void;
  onBranch: () => void;
  onSearchWeb: () => void;
};

/**
 * A long press on a reply (phones): the same actions as the row under the latest reply, as a small bottom sheet:
 * Copy, Save to Library (saved chats only), Share, Branch into a new chat and Search the web. Each row closes the
 * sheet, then runs.
 */
export function MessageActionsSheet({ actions, onClose }: { actions: MessageSheetActions | null; onClose: () => void }) {
  // iOS: Share and Search the web open over the app, so they wait until the sheet has gone (opened while it is still
  // closing, iOS would close them with it)
  const pending = useRef<(() => void) | null>(null);
  const run = (action: () => void) => {
    if (Platform.OS === 'ios') {
      pending.current = action;
      onClose();
      return;
    }
    onClose();
    action();
  };
  const onDismissed = () => {
    const action = pending.current;
    pending.current = null;
    action?.();
  };
  return (
    <BottomSheet visible={actions !== null} onClose={onClose} onDismissed={onDismissed} label="Message actions" role="menu" size="small">
      {actions ? (
        <MenuLayoutProvider value="sheet">
          <MenuActionRow label="Copy" icon={Copy} onPress={() => run(actions.onCopy)} />
          {actions.onToggleSaved && actions.saved !== undefined ? (
            <MenuActionRow
              label={actions.saved ? 'Remove from Library' : 'Save to Library'}
              icon={actions.saved ? BookmarkCheck : Bookmark}
              onPress={() => run(actions.onToggleSaved ?? (() => {}))}
            />
          ) : null}
          <MenuActionRow label="Share" icon={Share} onPress={() => run(actions.onShare)} />
          <MenuActionRow label="Branch into a new chat" icon={GitBranch} onPress={() => run(actions.onBranch)} />
          <MenuActionRow label="Search the web" icon={Globe} onPress={() => run(actions.onSearchWeb)} />
        </MenuLayoutProvider>
      ) : null}
    </BottomSheet>
  );
}
