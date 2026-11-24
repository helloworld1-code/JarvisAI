import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { AuthShell, PasswordField, PrimaryButton, AuthLink, AuthMessage } from '@/components/auth/auth-ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const submit = async () => {
    setError(''); setSuccess('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    if (password !== confirm) { setError('Your passwords do not match.'); return; }
    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) setError(updateError.message);
    else {
      setSuccess('Your password has been updated.');
      await supabase.auth.signOut();
      setTimeout(() => router.replace('/login'), 900);
    }
  };

  return <AuthShell title="Set new password" subtitle="Choose a new password for your Jarvis account.">
    <PasswordField label="New Password" value={password} onChangeText={setPassword} placeholder="Enter a new password" autoCapitalize="none" />
    <PasswordField label="Confirm New Password" value={confirm} onChangeText={setConfirm} placeholder="Re-enter your new password" autoCapitalize="none" />
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    {success ? <AuthMessage>{success}</AuthMessage> : null}
    <PrimaryButton title="Update Password" onPress={submit} loading={loading} />
    <View style={{ alignItems: 'center', marginTop: 8 }}><AuthLink onPress={() => router.replace('/login')}>Back to Sign In</AuthLink></View>
  </AuthShell>;
}
