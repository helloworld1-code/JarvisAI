import { useEffect, useRef, type RefObject } from 'react';
import { Platform } from 'react-native';

import { isDialogOpen } from '@/components/app-dialog';
import { isDesktopApp } from '@/lib/desktop-signin';

export type AppShortcuts = {
  /** Cmd/Ctrl+K: search the chats */
  search: () => void;
  /** Cmd/Ctrl+B: collapse or open the sidebar */
  toggleSidebar: () => void;
  /** Cmd/Ctrl+.: show or hide the right panel */
  togglePanel: () => void;
  /** Cmd/Ctrl+1 and 2: Jarvis Chat, Jarvis Code */
  chat: () => void;
  code: () => void;
  /** Cmd/Ctrl+,: Settings */
  settings: () => void;
  /** Cmd/Ctrl+N: a new chat (desktop app only: browsers keep Cmd/Ctrl+N for a new window) */
  newChat: () => void;
  /** Escape: stop the reply being written; returns false when there was nothing to stop (the key is left alone) */
  stop: () => boolean;
};

/** Web: whether a dialog, sheet, menu or overlay is open (React Native Web marks each Modal aria-modal), which gets Escape */
export const overlayOpen = () => isDialogOpen() || (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]') !== null);

/** Whether Cmd/Ctrl+N reaches the page: only in the Mac and Windows app, where no browser window takes it first */
export const canUseNewChatShortcut = () => isDesktopApp();

/**
 * The chat screen's keyboard shortcuts on the web (Cmd on a Mac, Ctrl elsewhere), with no Shift or Alt. They work while
 * typing too, as they all use Cmd/Ctrl. Escape on its own stops a reply that is being written. Not while another screen (Settings) is open on top: `active` says so.
 */
export function useAppShortcuts(active: RefObject<boolean>, shortcuts: AppShortcuts) {
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (!active.current) return;
      // Escape stops a reply, unless something on top (a menu, the "/" list, a dialog) used it already
      if (event.key === 'Escape') {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented || overlayOpen()) return;
        if (latest.current.stop()) event.preventDefault();
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const actions: Record<string, (() => void) | undefined> = {
        k: latest.current.search,
        b: latest.current.toggleSidebar,
        '.': latest.current.togglePanel,
        '1': latest.current.chat,
        '2': latest.current.code,
        ',': latest.current.settings,
        n: canUseNewChatShortcut() ? latest.current.newChat : undefined,
      };
      const action = actions[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      // not under a dialog, menu or the search box: Settings or another side would open behind it
      if (overlayOpen()) return;
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);
}
