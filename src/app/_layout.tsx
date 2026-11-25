import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '@/lib/supabase';
import { useStableColorScheme } from '@/components/auth/auth-ui';
import { completeAuthCallback, requiresGooglePasswordSetup } from '@/lib/auth-callback';

async function handleAuthUrl(url: string, enterRecoveryMode: () => void) {
  try {
    const parsed = new URL(url);
    const hasAuthPayload =
      parsed.searchParams.has('code') ||
      parsed.searchParams.has('token_hash') ||
      parsed.hash.includes('access_token=');
    if (!hasAuthPayload) return;

    const { user, isRecovery } = await completeAuthCallback(url);
    if (isRecovery) {
      enterRecoveryMode();
      router.replace('/reset-password');
    } else {
      router.replace(requiresGooglePasswordSetup(user) ? '/set-password' : '/');
    }
  } catch (error) {
    console.warn('Unable to complete Supabase auth deep link:', error);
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
      setNeedsPasswordSetup(requiresGooglePasswordSetup(data.session?.user ?? null));
      setSessionReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setSignedIn(Boolean(session));
      setNeedsPasswordSetup(requiresGooglePasswordSetup(session?.user ?? null));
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
