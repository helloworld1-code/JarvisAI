import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { AuthShell, Field, PrimaryButton, AuthLink, AuthMessage } from '@/components/auth/auth-ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const submit = async () => {
    setError(''); setSuccess('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    setLoading(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: 'jarvismobile://reset-password' });
    setLoading(false);
    if (resetError) setError(resetError.message);
    else setSuccess('If an account exists for that email, a password-reset link has been sent.');
  };

  return <AuthShell title="Forgot password?" subtitle="Enter the email address linked to your Jarvis account.">
    <Field label="Email Address" value={email} onChangeText={setEmail} placeholder="Enter your email address" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    {success ? <AuthMessage>{success}</AuthMessage> : null}
    <PrimaryButton title="Send Reset Link" onPress={submit} loading={loading} />
    <View style={{ alignItems: 'center', marginTop: 8 }}><AuthLink onPress={() => router.replace('/login')}>Back to Sign In</AuthLink></View>
  </AuthShell>;
}
