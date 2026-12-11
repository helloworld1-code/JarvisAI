import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import Head from 'expo-router/head';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { deleteAccount } from '@/lib/account';
import { DotGrid } from '@/components/dot-grid';
import { appAlert } from '@/components/app-dialog';
import { PipPeekCard } from '@/components/auth/auth-ui';
import { usePip } from '@/components/pip/use-pip';
import { VoicePickerSheet } from '@/components/voice/voice-picker-sheet';
import { useAppearancePreferences, type ThemePreference } from '@/context/appearance-preferences';
import { fetchProfile } from '@/lib/profile';
import { TONES, accentName, useSpeakingVoice } from '@/lib/speaking-voice';
import { authClient } from '@/lib/auth-client';
import { FONT, usePipColors } from '@/theme/pip';
import { LoadingDots } from '@/components/loading/loading-dots';

const THEME_CHOICES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

/** Settings in the Pip look: Pip peeks over the account card; appearance, about and log out below */
export default function SettingsScreen() {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pip = usePip();
  const { theme, setTheme } = useAppearancePreferences();
  // your email, from the session
  const { data: session } = authClient.useSession();
  const email = session?.user.email ?? '';
  const [signingOut, setSigningOut] = useState(false);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const speakingVoice = useSpeakingVoice();
  const [profile, setProfile] = useState<{ name: string; avatar: string | null; cover: string | null }>({
    name: '',
    avatar: null,
    cover: null,
  });

  // the profile (from your account) reloads each time Settings comes back into view, e.g. after editing it
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        try {
          const loaded = await fetchProfile();
          const avatar = loaded.avatarUrl;
          const cover = loaded.coverUrl;
          if (active) setProfile({ name: loaded.fullName, avatar, cover });
        } catch {
          // shown without profile details until the account can be reached
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );
  // desktop: the account card on the left, the settings on the right
  const wide = width >= 960;
  const pageWidth = Math.min(width - 64, 1040);
  const cardWidth = wide ? 380 : Math.min(width - 32, 560);

  const chooseTheme = useCallback(
    async (next: ThemePreference) => {
      pip.poke();
      const saved = await setTheme(next);
      if (!saved) appAlert('Appearance', 'Your choice could not be saved on this device.');
    },
    [pip, setTheme],
  );

  const performSignOut = useCallback(async () => {
    setSigningOut(true);
    pip.setAsleep(true);
    // ends this device's session on the server too
    const { error } = await authClient.signOut();
    if (error) {
      setSigningOut(false);
      pip.setAsleep(false);
      pip.error();
      appAlert('Could not log out', error.message ?? 'Please try again.');
      return;
    }
    router.replace('/login');
  }, [pip]);

  const confirmSignOut = useCallback(() => {
    appAlert('Log out?', 'Your chats stay saved to your account. You can sign in again at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void performSignOut() },
    ]);
  }, [performSignOut]);

  // deleting your account: explained, confirmed, then gone everywhere
  const [deleting, setDeleting] = useState(false);
  const confirmDeleteAccount = useCallback(() => {
    appAlert(
      'Delete your account?',
      'This permanently deletes your account and everything in it, on every device: chats, projects, saved replies, your profile and photos. It can\u2019t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: () => {
            setDeleting(true);
            pip.setAsleep(true);
            void deleteAccount()
              .then(() => router.replace('/login'))
              .catch((error: unknown) => {
                setDeleting(false);
                pip.setAsleep(false);
                pip.error();
                appAlert('Account not deleted', error instanceof Error ? error.message : 'Please try again.');
              });
          },
        },
      ],
    );
  }, [pip]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const version = Constants.expoConfig?.version ?? '1.0.0';
  const card = [styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')];

  const accountCard = (
          <PipPeekCard pip={pip} width={cardWidth} cardStyle={styles.accountCard}>
            <View style={[styles.cover, { backgroundColor: c.field }]}>
              {profile.cover ? <Image source={{ uri: profile.cover }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
            </View>
            <View style={styles.accountBody}>
              <View style={[styles.avatar, { backgroundColor: c.ink, borderColor: c.card }]}>
                {/* your initial underneath, the photo on top: if the photo can't load, the initial still shows */}
                <Text style={[styles.avatarInitial, { color: c.buttonText }]}>
                  {((profile.name || email).trim()[0] ?? 'J').toUpperCase()}
                </Text>
                {profile.avatar ? <Image source={{ uri: profile.avatar }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
              </View>
              <Text numberOfLines={1} style={[styles.accountName, { color: c.ink }]}>
                {profile.name || 'Add your name'}
              </Text>
              <Text numberOfLines={1} style={[styles.accountMeta, { color: c.muted }]}>
                {email || 'Your Jarvis account'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/profile')}
                style={({ pressed }) => [styles.editButton, { backgroundColor: c.button }, pressed && styles.pressed]}>
                <Text style={[styles.editLabel, { color: c.buttonText }]}>Edit profile</Text>
              </Pressable>
            </View>
          </PipPeekCard>
  );
  const settingsSections = (
    <>
          <View style={styles.section}>
            <Text style={[styles.caption, styles.sectionLabel, { color: c.muted }]}>Appearance</Text>
            <View style={card}>
              <GlassBackdrop mode={glass} dark={dark} />
              <Text style={[styles.rowTitle, { color: c.ink }]}>Theme</Text>
              <Text style={[styles.rowDetail, { color: c.muted }]}>System follows your phone&apos;s light or dark mode.</Text>
              <View style={[styles.segments, { backgroundColor: c.field, borderColor: c.fieldRim }]}>
                {THEME_CHOICES.map((choice) => {
                  const selected = theme === choice.id;
                  return (
                    <Pressable
                      key={choice.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${choice.label} theme`}
                      accessibilityState={{ selected }}
                      onPress={() => void chooseTheme(choice.id)}
                      style={({ pressed }) => [
                        styles.segment,
                        selected && { backgroundColor: c.ink },
                        pressed && !selected && styles.pressed,
                      ]}>
                      <Text style={[styles.segmentLabel, { color: selected ? c.buttonText : c.muted }]}>{choice.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={[styles.caption, styles.sectionLabel, { color: c.muted }]}>Voice</Text>
            <View style={card}>
              <GlassBackdrop mode={glass} dark={dark} />
              <View style={styles.infoRow}>
                <View style={styles.voiceCopy}>
                  <Text style={[styles.rowTitle, { color: c.ink }]}>Jarvis&apos;s voice</Text>
                  <Text style={[styles.rowDetail, { color: c.muted }]}>
                    {`${accentName(speakingVoice.accent)} accent · ${TONES.find((tone) => tone.id === speakingVoice.tone)?.label ?? 'Balanced'} tone`}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Change Jarvis's voice"
                  onPress={() => setVoicePickerOpen(true)}
                  style={({ pressed }) => [styles.changeButton, { backgroundColor: c.field, borderColor: c.fieldRim }, pressed && styles.pressed]}>
                  <Text style={[styles.editLabel, { color: c.ink }]}>Change</Text>
                </Pressable>
              </View>
              <Text style={[styles.rowDetail, { color: c.muted }]}>Used when Jarvis talks back in voice mode.</Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={[styles.caption, styles.sectionLabel, { color: c.muted }]}>About</Text>
            <View style={card}>
              <GlassBackdrop mode={glass} dark={dark} />
              <View style={styles.infoRow}>
                <Text style={[styles.rowTitle, { color: c.ink }]}>Version</Text>
                <Text style={[styles.mono, { color: c.muted }]}>{version}</Text>
              </View>
              <View style={[styles.divider, { backgroundColor: c.rim }]} />
              <View style={styles.infoRow}>
                <Text style={[styles.rowTitle, { color: c.ink }]}>Your data</Text>
                <Text style={[styles.rowValue, { color: c.muted }]}>Chats, projects and Library</Text>
              </View>
              <Text style={[styles.rowDetail, { color: c.muted }]}>
                Saved to your account and on this device. Temporary chats are never saved. Messages are sent to the AI
                service for replies, and voice to Groq for transcription.
              </Text>
              <View style={[styles.divider, { backgroundColor: c.rim }]} />
              {(
                [
                  ['Privacy Policy', '/privacy'],
                  ['Terms of Use', '/terms'],
                ] as const
              ).map(([label, href]) => (
                <Pressable
                  key={href}
                  accessibilityRole="link"
                  onPress={() => router.push(href)}
                  style={({ pressed }) => [styles.infoRow, pressed && styles.pressed]}>
                  <Text style={[styles.rowTitle, { color: c.ink }]}>{label}</Text>
                  <Text style={[styles.rowValue, { color: c.muted }]}>›</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Log out"
              disabled={signingOut}
              onPress={confirmSignOut}
              style={({ pressed }) => [styles.logout, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark), pressed && (glass === 'none' ? styles.pressed : glassPressed)]}>
              <GlassBackdrop mode={glass} dark={dark} />
              <Text style={[styles.logoutLabel, { color: c.error }]}>Log out</Text>
              {signingOut ? <LoadingDots color={c.error} /> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              accessibilityHint="Permanently deletes your account and everything in it"
              disabled={deleting || signingOut}
              onPress={confirmDeleteAccount}
              // the same pill as Log out, tinted red so the permanent action stands apart
              style={({ pressed }) => [styles.logout, { backgroundColor: c.dangerFill, borderColor: c.errorRim }, pressed && styles.pressed]}>
              {deleting ? <LoadingDots color={c.error} /> : null}
              <Text style={[styles.logoutLabel, { color: c.error }]}>{deleting ? 'Deleting your account\u2026' : 'Delete account'}</Text>
            </Pressable>
          </View>
    </>
  );

  return (
    <View style={[styles.screen, { backgroundColor: c.page, experimental_backgroundImage: c.glow }]}>
      <DotGrid />
      <Head>
        <title>Settings · JarvisAI</title>
      </Head>
      <VoicePickerSheet visible={voicePickerOpen} onClose={() => setVoicePickerOpen(false)} />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          onPress={goBack}
          style={({ pressed }) => [styles.backButton, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark), pressed && (glass === 'none' ? styles.pressed : glassPressed)]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text style={[styles.backIcon, { color: c.ink }]}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[styles.headerTitle, { color: c.ink }]}>
          Settings
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 20) + 24 }]}
        showsVerticalScrollIndicator={false}>
        {wide ? (
          <View style={[styles.columns, { width: pageWidth }]}>
            <View style={{ width: cardWidth }}>{accountCard}</View>
            <View style={styles.settingsColumn}>{settingsSections}</View>
          </View>
        ) : (
          <View style={{ width: cardWidth, alignSelf: 'center', gap: 22 }}>
            {accountCard}
            {settingsSections}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontSize: 30, lineHeight: 32, marginTop: -3 },
  headerTitle: { fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  headerSpacer: { width: 44, height: 44 },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 4 },
  accountCard: { padding: 0, overflow: 'hidden' },
  cover: { height: 96, overflow: 'hidden' },
  accountBody: { paddingHorizontal: 22, paddingBottom: 22, marginTop: -36, gap: 4 },
  editButton: { alignSelf: 'flex-start', height: 40, borderRadius: 20, paddingHorizontal: 18, justifyContent: 'center', marginTop: 12 },
  editLabel: { fontFamily: FONT.medium, fontSize: 14 },
  caption: { fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  avatarInitial: { fontFamily: FONT.medium, fontSize: 26 },
  accountName: { fontFamily: FONT.medium, fontSize: 18, letterSpacing: -0.3 },
  accountMeta: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  section: { gap: 10 },
  sectionLabel: { marginLeft: 6 },
  card: { borderWidth: 1, borderRadius: 26, borderCurve: 'continuous', padding: 20, gap: 8 },
  rowTitle: { fontFamily: FONT.medium, fontSize: 16 },
  rowDetail: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  rowValue: { fontFamily: FONT.regular, fontSize: 14 },
  mono: { fontFamily: FONT.medium, fontSize: 13, fontVariant: ['tabular-nums'] },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 26, padding: 4, marginTop: 8 },
  segment: { flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  segmentLabel: { fontFamily: FONT.medium, fontSize: 14 },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 32 },
  divider: { height: 1, marginVertical: 6 },
  logout: { height: 56, borderRadius: 28, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  logoutLabel: { fontFamily: FONT.medium, fontSize: 16 },
  pressed: { opacity: 0.7 },
  voiceCopy: { flex: 1, minWidth: 0, gap: 2 },
  changeButton: { height: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 18, justifyContent: 'center' },
  columns: { alignSelf: 'center', flexDirection: 'row', alignItems: 'flex-start', gap: 28, paddingTop: 12 },
  settingsColumn: { flex: 1, minWidth: 0, gap: 22, paddingTop: 24 },
});
