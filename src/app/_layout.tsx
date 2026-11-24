import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '@/lib/supabase';\nimport { useStableColorScheme } from '@/components/auth/auth-ui';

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
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSignedIn(Boolean(data.session));
      setSessionReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setSignedIn(Boolean(session));
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        router.replace('/reset-password');
      } else if (event === 'SIGNED_OUT') {
        setRecoveryMode(false);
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
    const inAuthGroup = ['login', 'register', 'forgot-password', 'reset-password'].includes(String(segments[0] ?? ''));
    if (!signedIn && !inAuthGroup) router.replace('/login');
    if (signedIn && inAuthGroup) router.replace('/');
  }, [sessionReady, signedIn, recoveryMode, segments]);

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
    </Stack>
  </>;
}
