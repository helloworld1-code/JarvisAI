// In place of src/lib/auth-client.ts in the tests: who is signed in, as far as the app knows
import { useSyncExternalStore } from 'react';

let session = null;
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function signedInAs(person) {
  session = person && { user: { id: person } };
  listeners.forEach((listener) => listener());
}

export const authClient = {
  useSession: () => ({ data: useSyncExternalStore(subscribe, () => session) }),
};
