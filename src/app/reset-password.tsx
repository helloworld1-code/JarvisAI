import { useRef, useState, type ComponentRef } from 'react';
import { router } from 'expo-router';
import { TextInput, View } from 'react-native';
import { AuthShell, PasswordField, PrimaryButton, AuthLink, AuthMessage } from '@/components/auth/auth-ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (loading) return;
    setError(''); setSuccess('');
    if (!isSupabaseConfigured) { setError('Add your Supabase URL and publishable key to the local .env file first.'); return; }
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    if (password !== confirm) { setError('Your passwords do not match.'); return; }
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setSuccess('Your password has been updated.');
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      setTimeout(() => router.replace('/login'), 900);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update your password.');
    } finally {
      setLoading(false);
    }
  };

  return <AuthShell title="Set new password" subtitle="Choose a new password for your Jarvis account.">
    <PasswordField label="New Password" value={password} onChangeText={setPassword} placeholder="Enter a new password" autoCapitalize="none" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => confirmRef.current?.focus()} />
    <PasswordField ref={confirmRef} label="Confirm New Password" value={confirm} onChangeText={setConfirm} placeholder="Re-enter your new password" autoCapitalize="none" returnKeyType="go" onSubmitEditing={() => void submit()} />
    {error ? <AuthMessage error>{error}</AuthMessage> : null}
    {success ? <AuthMessage>{success}</AuthMessage> : null}
    <PrimaryButton title="Update Password" onPress={submit} loading={loading} />
    <View style={{ alignItems: 'center', marginTop: 8 }}><AuthLink onPress={() => router.replace('/login')}>Back to Sign In</AuthLink></View>
  </AuthShell>;
}
