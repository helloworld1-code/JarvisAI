import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AuthLink, AuthMessage, AuthShell, PasswordField, PrimaryButton } from '@/components/auth/auth-ui';
import { passwordHint, passwordOk } from '@/lib/password-rules';
import { usePip } from '@/components/pip/use-pip';
import { authErrorMessage } from '@/lib/auth-flow';
import { authClient } from '@/lib/auth-client';

export default function ResetPasswordScreen() {
  // the one-time code from the reset link in your email (or why the link didn't work)
  const { token, error: linkError } = useLocalSearchParams<{ token?: string; error?: string }>();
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
    if (!token) return fail('Open the reset link from your email to choose a new password, or ask for a new link.');
    if (!passwordOk(password)) return fail(`Your password needs more. ${passwordHint(password)}`);
    if (password !== confirm) {
      setMismatch(true);
      return fail('Your passwords do not match.');
    }
    setLoading(true);
    pip.setStatus('loading');
    try {
      // the server checks the code, saves the new password and signs out your other sessions
      const { error: resetError } = await authClient.resetPassword({ newPassword: password, token });
      if (resetError) throw new Error(authErrorMessage(resetError, 'Unable to update your password.'));
      setDone(true);
      pip.setStatus('success');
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
      {!error && (linkError || !token) ? (
        <AuthMessage error>This reset link has expired or was already used. Ask for a new one.</AuthMessage>
      ) : null}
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
