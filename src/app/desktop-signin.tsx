import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthLink, AuthMessage, AuthShell, AuthText, PrimaryButton } from '@/components/auth/auth-ui';
import type { SocialProvider } from '@/components/auth/social-buttons';
import { usePip } from '@/components/pip/use-pip';
import { apiJson } from '@/lib/api';
import { connectUrl, isDesktopApp, newDesktopSignIn, pairingCode } from '@/lib/desktop-signin';
import { FONT, usePipColors } from '@/theme/pip';

const POLL_MS = 3000;
// the browser approval lasts 5 minutes; waiting a little longer covers a slow sign-in
const GIVE_UP_MS = 10 * 60 * 1000;
const NAME: Record<SocialProvider, string> = { google: 'Google', github: 'GitHub' };

/**
 * In the Mac and Windows apps: "Continue with Google" opens your browser, and this screen waits until you've signed
 * in there and pressed Connect, then opens Jarvis signed in.
 */
export default function DesktopSignInScreen() {
  const pip = usePip();
  const c = usePipColors();
  const params = useLocalSearchParams<{ provider?: string }>();
  const provider: SocialProvider = params.provider === 'github' ? 'github' : 'google';
  const [pair, setPair] = useState<{ verifier: string; challenge: string } | null>(null);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState('');
  const startedAt = useRef(0);

  const openBrowser = useCallback((challenge: string) => {
    // the desktop app opens this address in your browser instead of in its own window
    window.location.assign(connectUrl(challenge, provider));
  }, [provider]);

  const start = useCallback(async () => {
    const next = await newDesktopSignIn();
    startedAt.current = Date.now();
    setExpired(false);
    setError('');
    setPair(next);
    openBrowser(next.challenge);
  }, [openBrowser]);

  useEffect(() => {
    // only the desktop app can hand the page to the browser; anywhere else, sign in as usual
    if (!isDesktopApp()) {
      router.replace('/login');
      return;
    }
    pip.setStatus('loading');
    const timer = setTimeout(() => void start(), 0);
    return () => clearTimeout(timer);
    // runs once, when the screen opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pair || expired) return;
    let active = true;
    const timer = setInterval(async () => {
      if (Date.now() - startedAt.current > GIVE_UP_MS) {
        setExpired(true);
        pip.setStatus('idle');
        return;
      }
      try {
        const { status } = await apiJson<{ status: 'pending' | 'done' }>('/api/auth/desktop-signin/poll', {
          method: 'POST',
          json: { verifier: pair.verifier },
        });
        if (status === 'done' && active) {
          clearInterval(timer);
          pip.setStatus('success');
          // reload so every part of Jarvis picks up the new session
          window.location.replace('/');
        }
      } catch (e) {
        // a dropped connection or a busy server: keep waiting, and say so
        if (active) setError(e instanceof Error ? e.message : 'Jarvis could not reach its server.');
      }
    }, POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pair, expired, pip]);

  return (
    <AuthShell title="Continue in your browser" pip={pip}>
      <AuthText>
        {`Sign in with ${NAME[provider]} in the browser window that just opened, then press Connect. Check that your browser shows this code:`}
      </AuthText>
      <View style={[styles.codeBox, { borderColor: c.rim, backgroundColor: c.card }]}>
        <Text accessibilityLabel={pair ? `Code ${pairingCode(pair.challenge)}` : 'Code loading'} style={[styles.code, { color: c.ink }]}>
          {pair ? pairingCode(pair.challenge) : '•••• ••••'}
        </Text>
      </View>
      {expired ? (
        <AuthMessage error>This took too long, so it was stopped. Start again to get a new code.</AuthMessage>
      ) : error ? (
        <AuthMessage error>{error}</AuthMessage>
      ) : (
        <AuthMessage>Waiting for you to finish in the browser…</AuthMessage>
      )}
      <PrimaryButton
        title={expired ? 'Start again' : 'Open the browser again'}
        onPress={() => (expired || !pair ? void start() : openBrowser(pair.challenge))}
      />
      <View style={styles.links}>
        <AuthLink onPress={() => router.replace('/login')}>Cancel</AuthLink>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  codeBox: { alignSelf: 'center', borderWidth: 1, borderRadius: 16, paddingHorizontal: 22, paddingVertical: 12 },
  code: { fontFamily: FONT.semibold, fontSize: 28, letterSpacing: 2, fontVariant: ['tabular-nums'] },
  links: { alignItems: 'center' },
});
