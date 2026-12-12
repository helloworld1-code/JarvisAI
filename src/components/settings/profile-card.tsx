import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PipPeekCard } from '@/components/auth/auth-ui';
import type { PipController } from '@/components/pip/use-pip';
import { Button } from '@/components/ui/button';
import { FONT, usePipColors } from '@/theme/pip';

export type ProfileSummary = { name: string; avatar: string | null; cover: string | null };

/** Account → your cover, photo, name and email on the card Pip peeks over, with Edit profile beside your name */
export function ProfileCard({
  pip,
  width,
  profile,
  email,
  compact,
}: {
  pip: PipController;
  width: number;
  profile: ProfileSummary;
  email: string;
  compact: boolean;
}) {
  const c = usePipColors();
  return (
    <PipPeekCard pip={pip} width={width} cardStyle={styles.card}>
      <View style={[styles.cover, { backgroundColor: c.field }]}>
        {profile.cover ? <Image source={{ uri: profile.cover }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <View style={styles.body}>
        <View style={[styles.avatar, { backgroundColor: c.ink, borderColor: c.card }]}>
          <Text style={[styles.initial, { color: c.buttonText }]}>{((profile.name || email).trim()[0] ?? 'J').toUpperCase()}</Text>
          {profile.avatar ? <Image source={{ uri: profile.avatar }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
        </View>
        <View style={[styles.row, compact && styles.rowStacked]}>
          <View style={styles.copy}>
            <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
              {profile.name || 'Add your name'}
            </Text>
            <Text numberOfLines={1} style={[styles.email, { color: c.muted }]}>
              {email || 'Your Jarvis account'}
            </Text>
          </View>
          <Button label="Edit profile" variant="primary" size={compact ? 'lg' : 'md'} onPress={() => router.push('/profile')} />
        </View>
      </View>
    </PipPeekCard>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  cover: { height: 112, overflow: 'hidden' },
  body: { paddingHorizontal: 22, paddingBottom: 20, marginTop: -36 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  initial: { fontFamily: FONT.medium, fontSize: 26 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  rowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 12 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontFamily: FONT.medium, fontSize: 18, letterSpacing: -0.3 },
  email: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
});
