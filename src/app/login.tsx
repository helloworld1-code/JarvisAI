import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View, useColorScheme } from 'react-native';
import { AuthShell, Field, PasswordField, PrimaryButton, AuthLink, AuthDivider, SocialButtons, AuthMessage } from '@/components/auth/auth-ui';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

export default function LoginScreen() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  const dark = useColorScheme() === 'dark';
  const submit = async () => {
    setError('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) setError(error.message); else router.replace('/');
  };
  return <AuthShell title="Sign in" subtitle="Access your AI software engineer workspace.">
    <Field label="Email Address" value={email} onChangeText={setEmail} placeholder="Enter your email address" keyboardType="email-address" autoCapitalize="none" />
    <PasswordField label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password" />
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}><AuthLink onPress={() => router.push('/forgot-password')}>Forgot Password?</AuthLink></View>
    <PrimaryButton title="Login" onPress={submit} loading={loading} />
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    <AuthDivider label="OR CONTINUE WITH" />
    <SocialButtons />
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}><Text style={{ color: dark ? '#C3C6D7' : '#434655', fontSize: 16 }}>Don't have an account?</Text><AuthLink onPress={() => router.push('/register')}>Sign Up</AuthLink></View>
  </AuthShell>;
}
