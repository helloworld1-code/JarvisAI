import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Web only. The confirmation link in the sign-up email opens in a new tab (the email app decides that, and a page
 * can't bring you back to a tab you left). So the tabs talk: the new tab says "confirmed", a Jarvis tab that's still
 * signed out (the one that said "Check your email") answers, picks up the sign-in and opens Jarvis there, and the new
 * tab tells you that you can close it.
 */
const CHANNEL = 'jarvis-auth';

type Message = { type: 'verified' } | { type: 'taken-over' };

function openChannel() {
  return Platform.OS === 'web' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
}

/** In the new tab: tells the other Jarvis tabs the email is confirmed; true if one of them took over */
export function announceVerified(waitMs = 900): Promise<boolean> {
  const channel = openChannel();
  if (!channel) return Promise.resolve(false);
  return new Promise((resolve) => {
    const finish = (tookOver: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(tookOver);
    };
    const timer = setTimeout(() => finish(false), waitMs);
    channel.onmessage = (event: MessageEvent<Message>) => {
      if (event.data?.type === 'taken-over') finish(true);
    };
    channel.postMessage({ type: 'verified' } satisfies Message);
  });
}

/**
 * In every tab: a signed-out tab picks up the sign-in when another tab confirms the email. `listening` is false while
 * the session is still loading, once signed in, and on the confirmation tab itself (it would otherwise answer its
 * own message).
 */
export function useTakeOverVerifiedSignIn(listening: boolean, refetchSession: () => unknown) {
  useEffect(() => {
    if (!listening) return;
    const channel = openChannel();
    if (!channel) return;
    channel.onmessage = (event: MessageEvent<Message>) => {
      if (event.data?.type !== 'verified') return;
      channel.postMessage({ type: 'taken-over' } satisfies Message);
      // the confirmation signed you in (the cookie is shared by every tab); fetching the session opens Jarvis here
      void refetchSession();
    };
    return () => channel.close();
  }, [listening, refetchSession]);
}
