import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { AuthShell, PasswordField, PrimaryButton, AuthLink, AuthMessage } from '@/components/auth/auth-ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function SetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    if (password !== confirm) { setError('Your passwords do not match.'); return; }

    setLoading(true);
    try {
      const { data: current, error: currentError } = await supabase.auth.getUser();
      if (currentError) throw currentError;
      if (!current.user) throw new Error('Your Google session has expired. Sign in with Google again.');

      const providers = current.user.identities?.map((identity) => identity.provider) ?? [];
      if (!providers.includes('google')) throw new Error('Sign in with Google before setting a password for this account.');

      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;

      const { data: refreshed, error: refreshError } = await supabase.auth.getUser();
      if (refreshError) throw refreshError;
      const refreshedProviders = refreshed.user?.identities?.map((identity) => identity.provider) ?? [];
      if (!refreshedProviders.includes('email')) {
        throw new Error('The password was submitted, but Supabase has not confirmed the email sign-in method yet. Please try again.');
      }

      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to set your password.');
    } finally {
      setLoading(false);
    }
  };

  return <AuthShell title="Create your password" subtitle="Your Google account is already connected. Add a password so you can sign in with either Google or your email address.">
    <PasswordField label="New Password" value={password} onChangeText={setPassword} placeholder="Create a password" autoCapitalize="none" autoComplete="new-password" />
    <PasswordField label="Confirm Password" value={confirm} onChangeText={setConfirm} placeholder="Re-enter your password" autoCapitalize="none" autoComplete="new-password" />
    <AuthMessage>Your password is added to the currently signed-in account. Jarvis will not create a second account or ask you to confirm the same email again.</AuthMessage>
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    <PrimaryButton title="Save Password" onPress={submit} loading={loading} />
    <View style={{ alignItems: 'center', marginTop: 8 }}>
      <AuthLink onPress={() => supabase.auth.signOut().then(() => router.replace('/login'))}>Sign out and use another account</AuthLink>
    </View>
  </AuthShell>;
}
