import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '@/lib/supabase';
import { useStableColorScheme } from '@/components/auth/auth-ui';

function passwordSetupRequired(user: { identities?: Array<{ provider: string }> | null } | null) {
  const providers = user?.identities?.map((identity) => identity.provider) ?? [];
  return providers.includes('google') && !providers.includes('email');
}

async function handleAuthUrl(url: string, enterRecoveryMode: () => void) {
  try {
    const parsed = new URL(url);
    const params = new URLSearchParams(parsed.search);
    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    const tokenHash = params.get('token_hash') ?? hash.get('token_hash');
    const accessToken = hash.get('access_token') ?? params.get('access_token');
    const refreshToken = hash.get('refresh_token') ?? params.get('refresh_token');

    if (tokenHash) {
      enterRecoveryMode();
      await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
      router.replace('/reset-password');
    } else if (accessToken && refreshToken) {
      enterRecoveryMode();
      await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      router.replace('/reset-password');
    }
  } catch {
    // Invalid or unrelated deep links are ignored; auth errors are shown in the destination screen.
  }
}

export default function RootLayout() {
  const scheme = useStableColorScheme();
  const segments = useSegments();
  const [sessionReady, setSessionReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [needsPasswordSetup, setNeedsPasswordSetup] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSignedIn(Boolean(data.session));
      setNeedsPasswordSetup(passwordSetupRequired(data.session?.user ?? null));
      setSessionReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setSignedIn(Boolean(session));
      setNeedsPasswordSetup(passwordSetupRequired(session?.user ?? null));
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        router.replace('/reset-password');
      } else if (event === 'SIGNED_OUT') {
        setRecoveryMode(false);
        setNeedsPasswordSetup(false);
      }
      setSessionReady(true);
    });
    Linking.getInitialURL().then((url) => { if (url) void handleAuthUrl(url, () => setRecoveryMode(true)); });
    const linkSubscription = Linking.addEventListener('url', ({ url }) => { void handleAuthUrl(url, () => setRecoveryMode(true)); });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
      linkSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!sessionReady || recoveryMode) return;
    const route = String(segments[0] ?? '');
    const authRoutes = ['login', 'register', 'forgot-password', 'reset-password', 'set-password'];
    const inAuthRoute = authRoutes.includes(route);

    if (!signedIn && route !== 'login' && route !== 'register' && route !== 'forgot-password' && route !== 'reset-password') {
      router.replace('/login');
      return;
    }
    if (signedIn && needsPasswordSetup && route !== 'set-password') {
      router.replace('/set-password');
      return;
    }
    if (signedIn && inAuthRoute && route !== 'set-password') {
      router.replace('/');
      return;
    }
    if (signedIn && route === 'set-password' && !needsPasswordSetup) {
      router.replace('/');
    }
  }, [sessionReady, signedIn, needsPasswordSetup, recoveryMode, segments]);

  if (!sessionReady) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: scheme === 'dark' ? '#000000' : '#F4F6FB' }}><ActivityIndicator color="#5278F5" /></View>;
  }

  return <>
    <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: scheme === 'dark' ? '#000000' : '#F4F6FB' }, animation: 'fade' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="forgot-password" />
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="set-password" />
    </Stack>
  </>;
}
