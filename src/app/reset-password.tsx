import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AuthLink, AuthMessage, AuthShell, PasswordField, PrimaryButton } from '@/components/auth/auth-ui';
import { passwordHint, passwordOk } from '@/lib/password-rules';
import { usePip } from '@/components/pip/use-pip';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export default function ResetPasswordScreen() {
  const pip = usePip();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [mismatch, setMismatch] = useState(false);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);
  const ready = passwordOk(password) && password === confirm;
  const needs = password.length > 0 ? passwordHint(password) : '';

  const fail = (message: string) => {
    setError(message);
    pip.error();
  };

  const submit = async () => {
    if (loading || done) return;
    setError('');
    if (!isSupabaseConfigured) return fail('Add your Supabase URL and publishable key to the local .env file first.');
    if (!passwordOk(password)) return fail(`Your password needs more. ${passwordHint(password)}`);
    if (password !== confirm) {
      setMismatch(true);
      return fail('Your passwords do not match.');
    }
    setLoading(true);
    pip.setStatus('loading');
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setDone(true);
      pip.setStatus('success');
      const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
      if (signOutError) throw signOutError;
      setTimeout(() => router.replace('/login'), 1100);
    } catch (cause) {
      pip.setStatus('idle');
      fail(cause instanceof Error ? cause.message : 'Unable to update your password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="New password" subtitle="Choose a new password for your Jarvis account." pip={pip} ready={ready && !loading && !done}>
      <PasswordField
        label="Password"
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setMismatch(false);
        }}
        placeholder="8+ characters, Aa and 1"
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      <PasswordField
        ref={confirmRef}
        label="Confirm password"
        value={confirm}
        error={mismatch ? 'No match' : undefined}
        onChangeText={(text) => {
          setConfirm(text);
          setMismatch(false);
        }}
        placeholder="Type it again"
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      {done ? <AuthMessage success>Password updated. Sign in with your new password.</AuthMessage> : null}
      {needs && !error && !done ? <AuthMessage>{needs}</AuthMessage> : null}
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <PrimaryButton
        title="Update password"
        loadingLabel="Saving"
        onPress={() => void submit()}
        loading={loading}
        done={done ? 'Password updated' : undefined}
      />
      <View style={styles.center}>
        <AuthLink onPress={() => router.replace('/login')}>Back to sign in</AuthLink>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', marginTop: 6 },
});
