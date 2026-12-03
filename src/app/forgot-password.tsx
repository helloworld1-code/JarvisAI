import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CaptchaCancelled, useCaptcha } from '@/components/auth/captcha';
import { AuthLink, AuthMessage, AuthShell, Field, PrimaryButton } from '@/components/auth/auth-ui';
import { usePip } from '@/components/pip/use-pip';
import { appLink, authErrorMessage, captchaHeaders } from '@/lib/auth-flow';
import { authClient } from '@/lib/auth-client';

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_AFTER = 30;

export default function ForgotPasswordScreen() {
  const pip = usePip();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const { captcha, getToken } = useCaptcha();
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [wait, setWait] = useState(0);
  const ready = EMAIL_OK.test(email.trim());

  // the resend button counts down before it can be used again
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = async () => {
    if (loading) return;
    setError('');
    if (!ready) {
      setError('Enter the full email address linked to your account.');
      pip.error();
      return;
    }
    setLoading(true);
    pip.setStatus('loading');
    try {
      // Cloudflare Turnstile; usually invisible
      const captchaToken = await getToken();
      const { error: resetError } = await authClient.requestPasswordReset({
        email: email.trim(),
        // the reset link brings you back to the app's New password screen
        redirectTo: appLink('/reset-password'),
        fetchOptions: { headers: captchaHeaders(captchaToken) },
      });
      if (resetError) throw new Error(authErrorMessage(resetError, 'Unable to send a password-reset link.'));
      setSentTo(email.trim());
      setWait(RESEND_AFTER);
      pip.setStatus('success');
    } catch (cause) {
      pip.setStatus('idle');
      if (!(cause instanceof CaptchaCancelled)) pip.error();
      setError(cause instanceof Error ? cause.message : 'Unable to send a password-reset link.');
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthShell title="Check your email" pip={pip}>
        <AuthMessage>
          If an account exists for {sentTo}, a link to reset your password is on its way. Open it on this device.
        </AuthMessage>
        {error ? <AuthMessage error>{error}</AuthMessage> : null}
        <PrimaryButton
          title={wait > 0 ? 'Resend in' : 'Resend link'}
          countdown={wait}
          onPress={() => void send()}
          loading={loading}
          loadingLabel="Sending"
          disabled={wait > 0}
        />
        <View style={styles.links}>
          <AuthLink
            onPress={() => {
              setSentTo('');
              pip.setStatus('idle');
            }}>
            Use another email
          </AuthLink>
          <AuthLink onPress={() => router.replace('/login')}>Back to sign in</AuthLink>
        </View>
        {captcha}
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter the email linked to your Jarvis account and we'll send you a link."
      pip={pip}
      ready={ready && !loading}>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={() => void send()}
      />
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <PrimaryButton title="Send link" loadingLabel="Sending" onPress={() => void send()} loading={loading} />
      <View style={[styles.links, styles.center]}>
        <AuthLink onPress={() => router.replace('/login')}>Back to sign in</AuthLink>
      </View>
      {captcha}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  center: { justifyContent: 'center' },
});
