import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { AuthShell, Field, PasswordField, PrimaryButton, AuthLink, AuthDivider, SocialButtons, AuthMessage, useStableColorScheme } from '@/components/auth/auth-ui';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

function passwordSetupRequired(user: { identities?: Array<{ provider: string }> | null } | null) {
  const providers = user?.identities?.map((identity) => identity.provider) ?? [];
  return providers.includes('google') && !providers.includes('email');
}

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const dark = useStableColorScheme() === 'dark';

  const submit = async () => {
    setError('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const signInWithGoogle = async () => {
    setError('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    setGoogleLoading(true);
    try {
      const redirectTo = Linking.createURL('auth/callback');
      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (oauthError) throw oauthError;
      if (!data.url) throw new Error('Supabase did not return a Google sign-in URL.');
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === 'success') {
        const callback = new URL(result.url);
        const params = new URLSearchParams(callback.hash.replace(/^#/, ''));
        const code = callback.searchParams.get('code');
        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
        } else {
          const accessToken = params.get('access_token') ?? callback.searchParams.get('access_token');
          const refreshToken = params.get('refresh_token') ?? callback.searchParams.get('refresh_token');
          if (!accessToken || !refreshToken) throw new Error('Google sign-in did not return an authorization code or valid session tokens.');
          const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          if (sessionError) throw sessionError;
        }

        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        router.replace(passwordSetupRequired(userData.user) ? '/set-password' : '/');
      } else if (result.type === 'cancel' || result.type === 'dismiss') {
        setError('Google sign-in was cancelled.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in with Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return <AuthShell title="Sign in" subtitle="Access your AI software engineer workspace.">
    <Field label="Email Address" value={email} onChangeText={setEmail} placeholder="Enter your email address" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    <PasswordField label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password" autoCapitalize="none" />
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}><AuthLink onPress={() => router.push('/forgot-password')}>Forgot Password?</AuthLink></View>
    <PrimaryButton title="Login" onPress={submit} loading={loading} />
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    <AuthDivider label="OR CONTINUE WITH" />
    <SocialButtons onGooglePress={signInWithGoogle} googleLoading={googleLoading} />
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}><Text style={{ color: dark ? '#C3C6D7' : '#434655', fontSize: 16 }}>Don't have an account?</Text><AuthLink onPress={() => router.push('/register')}>Sign Up</AuthLink></View>
  </AuthShell>;
}
