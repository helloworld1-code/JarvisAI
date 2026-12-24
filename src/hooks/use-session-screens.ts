import { useEffect, useState } from 'react';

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

/** How long the first check may take before the loading screen says why */
const SLOW_MS = 5_000;

/**
 * Whether a failed session check leaves open who you are: the server is still starting (or can't be reached from this
 * page), rather than telling that nobody is signed in. Phones without a connection open with the copy of your session
 * they keep, so there no copy means signed out.
 */
export function sessionUnanswered(error: unknown, os: string) {
  if (!error) return false;
  const { status } = error as { status?: unknown };
  return typeof status === 'number' && status > 0 ? status === 429 || status >= 500 : os === 'web';
}

/**
 * What the session means for the screens: signed out, only the sign-in screens (and the open pages); signed in, not
 * the sign-in screens. `isPending` is Better Auth's own.
 */
export function useSessionScreens({
  isPending,
  unanswered = false,
  userId,
  route,
  returnTo,
}: {
  isPending: boolean;
  /** the last check failed without telling who you are (sessionUnanswered) */
  unanswered?: boolean;
  /** who is signed in, or null */
  userId: string | null;
  route: string;
  /** a page that waits until you've signed in */
  returnTo: string | null;
}) {
  const open = OPEN_ROUTES.includes(route);
  const signIn = AUTH_ROUTES.includes(route);
  // the server didn't say who you are yet; the pages for everyone don't wait for that
  const unknown = isPending || (unanswered && userId === null);
  const answered = !unknown || (!isPending && (signIn || open));

  // Better Auth says "loading" again each time it rechecks a signed-out session: whenever the app or the tab comes
  // back to the front, on an iPhone even after Face ID has filled in your password. The screens stay then: taking them
  // away would empty the form and start the app over at the sign-in screen.
  const [ready, setReady] = useState(answered);
  if (answered && !ready) setReady(true);

  // Says that Jarvis is waking up once a check failed or takes long, until there is an answer (it's checked again and again)
  const [late, setLate] = useState(false);
  if (!isPending && unknown && !late) setLate(true);
  else if (!unknown && late) setLate(false);
  useEffect(() => {
    if (!unknown || late) return;
    const timer = setTimeout(() => setLate(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [unknown, late]);

  // Someone signed in: every screen starts anew, so nothing of the last person stays on them (the open chat, a
  // half-filled form), also when they signed in from another tab. Signing out leaves the screens as they are.
  const [person, setPerson] = useState({ id: userId, visit: 0 });
  if (userId !== person.id) setPerson({ id: userId, visit: userId ? person.visit + 1 : person.visit });

  const signedIn = userId !== null;
  let redirectTo: string | null = null;
  if (!unknown) {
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
    covered: redirectTo !== null || (ready && unknown && !signIn && !open),
    /** the loading face says that Jarvis is waking up */
    waking: late && unknown && !signIn && !open,
    /** another number each time someone signs in */
    visit: person.visit,
  };
}
