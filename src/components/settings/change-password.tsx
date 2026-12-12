import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { passwordHint, passwordOk } from '@/lib/password-rules';
import { FONT, usePipColors } from '@/theme/pip';

import { SettingsBlock, SettingsNote, useSettingsCompact } from './settings-section';

/** Account → Password: the current password, then the new one twice, and an explicit Change password (signs out your other devices) */
export function ChangePassword() {
  const c = usePipColors();
  const compact = useSettingsCompact();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const mismatch = again.length > 0 && again !== next;
  const ready = current.length > 0 && passwordOk(next) && next === again && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setMessage(null);
    const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setBusy(false);
    if (error) {
      setMessage({ text: error.message ?? 'Your password was not changed. Please try again.', error: true });
      return;
    }
    setCurrent('');
    setNext('');
    setAgain('');
    setMessage({ text: 'Password changed. Your other devices were signed out.', error: false });
  };

  const field = (label: string, value: string, onChange: (text: string) => void, autoComplete: 'current-password' | 'new-password') => (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: c.ink }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={autoComplete}
        textContentType={autoComplete === 'current-password' ? 'password' : 'newPassword'}
        maxLength={128}
        style={[styles.input, { color: c.ink, backgroundColor: c.field, borderColor: c.fieldRim }]}
      />
    </View>
  );

  return (
    <SettingsBlock>
      <SettingsNote>If you signed up with Google, GitHub or Facebook, your account has no password to change.</SettingsNote>
      {field('Current password', current, setCurrent, 'current-password')}
      {field('New password', next, setNext, 'new-password')}
      {next && !passwordOk(next) ? <SettingsNote>{passwordHint(next)}</SettingsNote> : null}
      {field('New password again', again, setAgain, 'new-password')}
      {mismatch ? <SettingsNote tone="error">The new passwords don&apos;t match.</SettingsNote> : null}
      {message ? (
        <SettingsNote alert tone={message.error ? 'error' : 'success'}>
          {message.text}
        </SettingsNote>
      ) : null}
      <View style={styles.footer}>
        <Button
          label="Change password"
          variant="primary"
          size={compact ? 'lg' : 'md'}
          fullWidth={compact}
          disabled={!ready && !busy}
          loading={busy}
          onPress={() => void submit()}
        />
      </View>
    </SettingsBlock>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  fieldLabel: { fontFamily: FONT.medium, fontSize: 13 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontFamily: FONT.regular, fontSize: 15 },
  footer: { flexDirection: 'row', justifyContent: 'flex-end' },
});
