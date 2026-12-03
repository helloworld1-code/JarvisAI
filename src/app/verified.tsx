import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthLink, AuthMessage, AuthShell } from '@/components/auth/auth-ui';
import { usePip } from '@/components/pip/use-pip';
import { authClient } from '@/lib/auth-client';
import { announceVerified } from '@/lib/auth-tabs';

/**
 * Where the confirmation link in the sign-up email lands (in a new tab on the web). If the tab that said "Check your
 * email" is still open, it opens Jarvis and this tab says you can close it; otherwise Jarvis opens right here.
 */
export default function VerifiedScreen() {
  const pip = usePip();
  const { data: session } = authClient.useSession();
  const signedIn = Boolean(session);
  const [elsewhere, setElsewhere] = useState(false);

  useEffect(() => {
    let active = true;
    void announceVerified().then((tookOver) => {
      if (!active) return;
      if (tookOver) {
        setElsewhere(true);
        pip.setStatus('success');
        // closes the tab when the browser allows it (only tabs a page opened itself); otherwise the message stays
        window.close();
        return;
      }
      // no other Jarvis tab is waiting: carry on here
      router.replace(signedIn ? '/' : { pathname: '/login', params: { verified: '1' } });
    });
    return () => {
      active = false;
    };
    // runs once, when the link opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AuthShell title="Email confirmed" pip={pip}>
      {elsewhere ? (
        <>
          <AuthMessage success>You’re signed in on your other Jarvis tab. You can close this one.</AuthMessage>
          <View style={styles.links}>
            <AuthLink onPress={() => router.replace(signedIn ? '/' : '/login')}>Continue in this tab</AuthLink>
          </View>
        </>
      ) : (
        <AuthMessage>Opening Jarvis…</AuthMessage>
      )}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  links: { alignItems: 'center' },
});
