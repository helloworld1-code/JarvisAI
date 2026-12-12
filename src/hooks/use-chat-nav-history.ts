import { useState } from 'react';

import type { Workspace } from '@/lib/chat-history';

/** A place in the app's own history: a saved chat, or a new (empty) chat on one side */
export type ChatPlace = { id: string | null; workspace: Workspace };

const LIMIT = 50;
const same = (a: ChatPlace | undefined, b: ChatPlace) => a !== undefined && a.id === b.id && a.workspace === b.workspace;

/**
 * Back and forward for the sidebar header: the chats you opened in this visit, like a browser's history (not saved).
 * An empty new chat is replaced by the chat it becomes, so Back never lands on a blank page you never used. Chats that
 * were deleted since are skipped.
 */
export function useChatNavHistory({
  current,
  enabled,
  exists,
}: {
  current: ChatPlace;
  /** off in a temporary (incognito) chat */
  enabled: boolean;
  exists: (id: string) => boolean;
}) {
  const [state, setState] = useState<{ places: ChatPlace[]; index: number }>(() => ({ places: [current], index: 0 }));

  // follow the chat on screen (adjusting state while rendering, as React recommends for values derived from props)
  if (enabled && !same(state.places[state.index], current)) {
    const here = state.places[state.index];
    const kept = state.places.slice(0, here && here.id === null ? state.index : state.index + 1);
    const places = [...kept, current].slice(-LIMIT);
    setState({ places, index: places.length - 1 });
  }

  const usable = (place: ChatPlace | undefined) => place !== undefined && (place.id === null || exists(place.id));
  const findFrom = (start: number, step: -1 | 1) => {
    for (let i = start; i >= 0 && i < state.places.length; i += step) if (usable(state.places[i])) return i;
    return -1;
  };
  const backIndex = enabled ? findFrom(state.index - 1, -1) : -1;
  const forwardIndex = enabled ? findFrom(state.index + 1, 1) : -1;

  // moves through the history and returns the place to show (the caller opens it), or null when there is none
  const travel = (index: number): ChatPlace | null => {
    const place = state.places[index];
    if (index < 0 || !place) return null;
    setState({ places: state.places, index });
    return place;
  };

  return {
    canBack: backIndex >= 0,
    canForward: forwardIndex >= 0,
    back: () => travel(backIndex),
    forward: () => travel(forwardIndex),
  };
}
