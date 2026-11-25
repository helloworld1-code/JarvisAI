import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { AuthShell, Field, PasswordField, PrimaryButton, AuthLink, AuthMessage, useStableColorScheme } from '@/components/auth/auth-ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function RegisterScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const dark = useStableColorScheme() === 'dark';

  const submit = async () => {
    setError(''); setSuccess('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    if (!email.trim()) { setError('Enter your email address.'); return; }
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    if (password !== confirm) { setError('Your passwords do not match.'); return; }
    setLoading(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({ email: email.trim(), password });
      if (signUpError) throw signUpError;
      if (!data.session) {
        setSuccess('If this is a new email account, check your inbox for a confirmation link. If you already use Google with this email, choose Continue with Google on the sign-in screen; Jarvis will let you add a password to that same account.');
      } else {
        router.replace('/');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to create your account.');
    } finally {
      setLoading(false);
    }
  };

  return <AuthShell title="Create account" subtitle="Set up your Jarvis workspace.">
    <Field label="Email Address" value={email} onChangeText={setEmail} placeholder="Enter your email address" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    <PasswordField label="Password" value={password} onChangeText={setPassword} placeholder="Create a password" autoCapitalize="none" />
    <PasswordField label="Confirm Password" value={confirm} onChangeText={setConfirm} placeholder="Re-enter your password" autoCapitalize="none" />
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    {success ? <AuthMessage>{success}</AuthMessage> : null}
    <PrimaryButton title="Create Account" onPress={submit} loading={loading} />
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
      <Text style={{ color: dark ? '#C3C6D7' : '#434655', fontSize: 14 }}>Already have an account?</Text>
      <AuthLink onPress={() => router.replace('/login')}>Sign In</AuthLink>
    </View>
  </AuthShell>;
}
