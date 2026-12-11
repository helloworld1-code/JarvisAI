import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthLink, AuthMessage, AuthShell, AuthText, PrimaryButton } from '@/components/auth/auth-ui';
import { SocialButtons, type SocialProvider } from '@/components/auth/social-buttons';
import { usePip } from '@/components/pip/use-pip';
import { apiJson } from '@/lib/api';
import { authClient } from '@/lib/auth-client';
import { authErrorMessage } from '@/lib/auth-flow';
import { DESKTOP_KEY, pairingCode } from '@/lib/desktop-signin';
import { rememberReturnTo } from '@/lib/return-to';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * Opened in your browser by the JarvisAI Mac or Windows app: sign in here (with Google, where your browser may already
 * be signed in), check the code matches the app's, and press Connect. The app then signs itself in.
 *
 * With in_app=1 it opens inside the desktop app's own window instead, for the Jarvis Code window: you're usually
 * signed in there already, so you only check the code and press Connect. With app=cli it's for the Jarvis CLI in your
 * terminal: every way of signing in is offered, and signing in with email comes back here.
 */
export default function ConnectDesktopScreen() {
  const pip = usePip();
  const c = usePipColors();
  const params = useLocalSearchParams<{ challenge?: string; provider?: string; failed?: string; in_app?: string; app?: string }>();
  // the Jarvis Code window asking, inside the desktop app's main window
  const inApp = params.in_app === '1';
  // the Jarvis CLI asking, from your terminal
  const forCli = params.app === 'cli';
  const challenge = typeof params.challenge === 'string' && DESKTOP_KEY.test(params.challenge) ? params.challenge : null;
  const provider: SocialProvider = params.provider === 'github' ? 'github' : 'google';
  const { data: session, isPending } = authClient.useSession();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(params.failed ? 'Sign-in didn’t work. Please try again.' : '');

  const signIn = async (choice: SocialProvider) => {
    setBusy(choice);
    setError('');
    // come back to this same page (with its code) once you're signed in
    const here = window.location.href.replace(/[?&]failed=1/, '');
    const { error: problem } = await authClient.signIn.social({
      provider: choice,
      callbackURL: here,
      errorCallbackURL: `${here}&failed=1`,
    });
    if (problem) {
      setBusy(null);
      setError(authErrorMessage(problem, 'Sign-in didn’t work. Please try again.'));
    }
  };

  // signed out: go straight to the sign-in you chose in the app, once (if it fails, the button below tries again)
  useEffect(() => {
    if (isPending || session || !challenge || params.failed || inApp || forCli) return;
    const key = `jarvis.connectDesktop.${challenge}`;
    if (sessionStorage.getItem(key)) return;
    const timer = setTimeout(() => {
      sessionStorage.setItem(key, '1');
      void signIn(provider);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending, session, challenge]);

  const connect = async () => {
    if (!challenge) return;
    setConnecting(true);
    setError('');
    try {
      await apiJson('/api/auth/desktop-signin/approve', { method: 'POST', json: { challenge } });
      setConnected(true);
      pip.setStatus('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work. Please try again.');
      pip.error();
    } finally {
      setConnecting(false);
    }
  };

  const switchAccount = async () => {
    await authClient.signOut();
    await signIn(provider);
  };

  if (!challenge) {
    return (
      <AuthShell title="Connect the desktop app" pip={pip}>
        <AuthMessage error>This link isn’t complete. In the JarvisAI app, choose Continue with Google again.</AuthMessage>
        <View style={styles.links}>
          <AuthLink onPress={() => router.replace('/')}>Open JarvisAI here instead</AuthLink>
        </View>
      </AuthShell>
    );
  }

  const code = (
    <View style={[styles.codeBox, { borderColor: c.rim, backgroundColor: c.card }]}>
      <Text accessibilityLabel={`Code ${pairingCode(challenge)}`} style={[styles.code, { color: c.ink }]}>
        {pairingCode(challenge)}
      </Text>
    </View>
  );

  if (connected && forCli) {
    return (
      <AuthShell title="You’re connected" pip={pip}>
        <AuthMessage success>Go back to your terminal. Jarvis is signing you in there now. You can close this tab.</AuthMessage>
      </AuthShell>
    );
  }

  if (!session && forCli) {
    const signInWithEmail = () => {
      // come back to this page, with its code, once you've signed in
      rememberReturnTo(`${window.location.pathname}${window.location.search}`);
      router.push('/login');
    };
    return (
      <AuthShell title="Connect the Jarvis CLI" pip={pip}>
        <AuthText>Sign in to finish signing in to Jarvis in your terminal. It shows this code:</AuthText>
        {code}
        {error ? <AuthMessage error>{error}</AuthMessage> : null}
        <PrimaryButton title="Sign in with email" onPress={signInWithEmail} />
        <SocialButtons providers={['google', 'github']} onPress={(choice) => void signIn(choice)} busy={busy} />
      </AuthShell>
    );
  }

  if (session && forCli) {
    return (
      <AuthShell title="Connect the Jarvis CLI?" pip={pip}>
        <AuthText>{`Signed in as ${session.user.email}. Press Connect to sign Jarvis in your terminal in to this account.`}</AuthText>
        {code}
        <AuthMessage>Only connect if your terminal is showing this same code right now. If someone sent you this link, don’t connect.</AuthMessage>
        {error ? <AuthMessage error>{error}</AuthMessage> : null}
        <PrimaryButton title="Connect" loadingLabel="Connecting" loading={connecting} onPress={() => void connect()} />
        <View style={styles.links}>
          {/* signs out here; the page then offers every way of signing in */}
          <AuthLink onPress={() => void authClient.signOut()}>Use a different account</AuthLink>
        </View>
      </AuthShell>
    );
  }

  if (connected && inApp) {
    return (
      <AuthShell title="Jarvis Code is connected" pip={pip}>
        <AuthMessage success>Go back to the Jarvis Code window. It’s signing in now.</AuthMessage>
        <View style={styles.links}>
          <AuthLink onPress={() => router.replace('/')}>Back to Jarvis</AuthLink>
        </View>
      </AuthShell>
    );
  }

  if (!session && inApp) {
    return (
      <AuthShell title="Connect Jarvis Code" pip={pip}>
        <AuthText>Sign in to JarvisAI in this window first. Then press Sign in in the Jarvis Code window again.</AuthText>
        <View style={styles.links}>
          <AuthLink onPress={() => router.replace('/login')}>Sign in</AuthLink>
        </View>
      </AuthShell>
    );
  }

  if (session && inApp) {
    return (
      <AuthShell title="Connect Jarvis Code?" pip={pip}>
        <AuthText>{`Signed in as ${session.user.email}. Press Connect to sign the Jarvis Code window in to this account.`}</AuthText>
        {code}
        <AuthMessage>Only connect if the Jarvis Code window is showing this same code right now.</AuthMessage>
        {error ? <AuthMessage error>{error}</AuthMessage> : null}
        <PrimaryButton title="Connect" loadingLabel="Connecting" loading={connecting} onPress={() => void connect()} />
        <View style={styles.links}>
          <AuthLink onPress={() => router.replace('/')}>Cancel</AuthLink>
        </View>
      </AuthShell>
    );
  }

  if (connected) {
    return (
      <AuthShell title="You’re connected" pip={pip}>
        <AuthMessage success>Go back to the JarvisAI app — it’s signing you in now. You can close this tab.</AuthMessage>
      </AuthShell>
    );
  }

  if (!session) {
    return (
      <AuthShell title="Connect the desktop app" pip={pip}>
        <AuthText>Sign in to finish signing in to the JarvisAI app on this computer. It shows this code:</AuthText>
        {code}
        {error ? <AuthMessage error>{error}</AuthMessage> : null}
        <SocialButtons providers={[provider]} onPress={(choice) => void signIn(choice)} busy={busy} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Connect the desktop app?" pip={pip}>
      <AuthText>{`Signed in as ${session.user.email}. Press Connect to sign the JarvisAI app on this computer in to this account.`}</AuthText>
      {code}
      <AuthMessage>
        Only connect if the JarvisAI app is showing this same code right now. If someone sent you this link, don’t connect.
      </AuthMessage>
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <PrimaryButton title="Connect" loadingLabel="Connecting" loading={connecting} onPress={() => void connect()} />
      <View style={styles.links}>
        <AuthLink onPress={() => void switchAccount()}>Use a different account</AuthLink>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  codeBox: { alignSelf: 'center', borderWidth: 1, borderRadius: 16, paddingHorizontal: 22, paddingVertical: 12 },
  code: { fontFamily: FONT.semibold, fontSize: 28, letterSpacing: 2, fontVariant: ['tabular-nums'] },
  links: { alignItems: 'center' },
});
