import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { AuthShell, Field, PrimaryButton, AuthLink, AuthMessage } from '@/components/auth/auth-ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getAuthRedirectUrl } from '@/lib/auth-redirect';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const submit = async () => {
    if (loading) return;
    setError(''); setSuccess('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: getAuthRedirectUrl() });
      if (resetError) setError(resetError.message);
      else setSuccess('If an account exists for that email, a password-reset link has been sent.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create a password-reset link.');
    } finally {
      setLoading(false);
    }
  };

  return <AuthShell title="Forgot password?" subtitle="Enter the email address linked to your Jarvis account.">
    <Field label="Email Address" value={email} onChangeText={setEmail} placeholder="Enter your email address" keyboardType="email-address" autoCapitalize="none" autoComplete="email" returnKeyType="send" onSubmitEditing={() => void submit()} />
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    {success ? <AuthMessage>{success}</AuthMessage> : null}
    <PrimaryButton title="Send Reset Link" onPress={submit} loading={loading} />
    <View style={{ alignItems: 'center', marginTop: 8 }}><AuthLink onPress={() => router.replace('/login')}>Back to Sign In</AuthLink></View>
  </AuthShell>;
}
