import { useState } from 'react';

/**
 * The sign-in screens, for people who are signed out (desktop-signin: the Mac and Windows apps waiting while you sign
 * in with Google in your browser)
 */
const AUTH_ROUTES = ['login', 'register', 'forgot-password', 'reset-password', 'desktop-signin'];

/**
 * Open to everyone, signed in or not: the Terms of Use and Privacy Policy, the page the email confirmation link lands
 * on (it decides itself where to go), and the browser page that connects the desktop app
 */
const OPEN_ROUTES = ['terms', 'privacy', 'verified', 'connect-desktop'];

/**
 * What the session means for the screens: signed out, only the sign-in screens (and the open pages); signed in, not
 * the sign-in screens. `isPending` is Better Auth's own.
 */
export function useSessionScreens({
  isPending,
  userId,
  route,
  returnTo,
}: {
  isPending: boolean;
  /** who is signed in, or null */
  userId: string | null;
  route: string;
  /** a page that waits until you've signed in */
  returnTo: string | null;
}) {
  // Better Auth says "loading" again each time it rechecks a signed-out session: whenever the app or the tab comes
  // back to the front, on an iPhone even after Face ID has filled in your password. The screens stay then: taking them
  // away would empty the form and start the app over at the sign-in screen.
  const [ready, setReady] = useState(!isPending);
  if (!isPending && !ready) setReady(true);

  // Someone signed in: every screen starts anew, so nothing of the last person stays on them (the open chat, a
  // half-filled form), also when they signed in from another tab. Signing out leaves the screens as they are.
  const [person, setPerson] = useState({ id: userId, visit: 0 });
  if (userId !== person.id) setPerson({ id: userId, visit: userId ? person.visit + 1 : person.visit });

  const signedIn = userId !== null;
  const open = OPEN_ROUTES.includes(route);
  const signIn = AUTH_ROUTES.includes(route);
  let redirectTo: string | null = null;
  if (!isPending) {
    if (returnTo) redirectTo = returnTo;
    else if (!signedIn && !signIn && !open) redirectTo = '/login';
    // a password-reset link works even while signed in
    else if (signedIn && signIn && route !== 'reset-password') redirectTo = '/';
  }

  return {
    /** the first answer is here: the screens can show, and stay */
    ready,
    redirectTo,
    /** the loading face goes over a screen you're about to leave, and over home while your sign-in is still arriving */
    covered: redirectTo !== null || (ready && isPending && !signIn && !open),
    /** another number each time someone signs in */
    visit: person.visit,
  };
}
