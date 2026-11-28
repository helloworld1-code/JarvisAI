// Lets another screen (the Library) ask the home screen to open a saved chat.
type Listener = (conversationId: string) => void;

const listeners = new Set<Listener>();

export function requestOpenChat(conversationId: string) {
  for (const listener of listeners) listener(conversationId);
}

export function subscribeToOpenChat(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
