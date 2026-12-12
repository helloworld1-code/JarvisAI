import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { authClient } from '@/lib/auth-client';

const keyFor = (userId: string) => `jarvis.sidebar.v1.${userId}`;

/**
 * Whether the wide-window sidebar is collapsed to its rail, remembered on this device for each account (Cmd/Ctrl+B or
 * the collapse button changes it). Starts open until the saved choice is read.
 */
export function useSidebarCollapsed(): [boolean, (next: boolean | ((current: boolean) => boolean)) => void] {
  const { data: session } = authClient.useSession();
  const userId = session?.user.id ?? null;
  const [state, setState] = useState<{ userId: string | null; collapsed: boolean }>({ userId: null, collapsed: false });

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void AsyncStorage.getItem(keyFor(userId))
      .then((raw) => {
        if (active) setState({ userId, collapsed: raw === 'collapsed' });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId]);

  const setCollapsed = useCallback(
    (next: boolean | ((current: boolean) => boolean)) => {
      setState((current) => {
        const collapsed = typeof next === 'function' ? next(current.collapsed) : next;
        if (userId) void AsyncStorage.setItem(keyFor(userId), collapsed ? 'collapsed' : 'open').catch(() => undefined);
        return { userId, collapsed };
      });
    },
    [userId],
  );

  // another account's choice never carries over
  return [state.userId === userId ? state.collapsed : false, setCollapsed];
}
