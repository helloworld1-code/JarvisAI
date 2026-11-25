import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useStableColorScheme } from '@/components/auth/auth-ui';
import { supabase } from '@/lib/supabase';

export default function HomeScreen() {
  const dark = useStableColorScheme() === 'dark';
  const [email, setEmail] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const colors = useMemo(
    () => ({
      background: dark ? '#000000' : '#F4F6FB',
      panel: dark ? '#191B23' : '#FFFFFF',
      panelSoft: dark ? '#20232D' : '#F8F9FD',
      text: dark ? '#F4F5FA' : '#171923',
      muted: dark ? '#A6AABD' : '#74798A',
      border: dark ? '#343846' : '#E1E5EF',
      primary: dark ? '#8298FF' : '#4169E8',
      primarySoft: dark ? '#272E49' : '#EEF2FF',
    }),
    [dark],
  );

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setEmail(data.user?.email ?? '');
    });
    return () => {
      active = false;
    };
  }, []);

  const initials = email ? email.slice(0, 1).toUpperCase() : 'J';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const signOut = async () => {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut();
    setSigningOut(false);
    if (error) console.warn('Unable to sign out:', error.message);
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.brand}>
            <Image
              source={require('../../../assets/images/jarvis-logo.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <View>
              <Text style={[styles.brandName, { color: colors.text }]}>JARVIS</Text>
              <Text style={[styles.brandCaption, { color: colors.muted }]}>ENGINEERING WORKSPACE</Text>
            </View>
          </View>
          <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.avatarText, { color: colors.primary }]}>{initials}</Text>
          </View>
        </View>

        <View style={styles.intro}>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>{greeting}</Text>
          <Text style={[styles.title, { color: colors.text }]}>What are we building today?</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Your AI software engineering workspace is ready.
          </Text>
        </View>

        <View style={[styles.heroCard, { backgroundColor: colors.panel, borderColor: colors.border }]}>
          <View style={[styles.heroIcon, { backgroundColor: colors.primarySoft }]}>
            <Text style={[styles.heroIconText, { color: colors.primary }]}>✦</Text>
          </View>
          <Text style={[styles.cardEyebrow, { color: colors.primary }]}>YOUR WORKSPACE</Text>
          <Text style={[styles.heroTitle, { color: colors.text }]}>A clear space to create.</Text>
          <Text style={[styles.body, { color: colors.muted }]}>
            Your projects, tasks, and engineering activity will live here as we build out Jarvis.
          </Text>
          <View style={[styles.statusRow, { borderTopColor: colors.border }]}>
            <View style={[styles.statusDot, { backgroundColor: '#36B37E' }]} />
            <Text style={[styles.statusText, { color: colors.muted }]}>You’re signed in</Text>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Workspace overview</Text>
          <Text style={[styles.sectionHint, { color: colors.muted }]}>Coming next</Text>
        </View>

        <View style={styles.grid}>
          <View style={[styles.featureCard, { backgroundColor: colors.panel, borderColor: colors.border }]}>
            <View style={[styles.featureIcon, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.featureIconText, { color: colors.primary }]}>⌘</Text>
            </View>
            <Text style={[styles.featureTitle, { color: colors.text }]}>Projects</Text>
            <Text style={[styles.featureBody, { color: colors.muted }]}>
              Your codebases and workspaces.
            </Text>
          </View>
          <View style={[styles.featureCard, { backgroundColor: colors.panel, borderColor: colors.border }]}>
            <View style={[styles.featureIcon, { backgroundColor: colors.primarySoft }]}>
              <Text style={[styles.featureIconText, { color: colors.primary }]}>◷</Text>
            </View>
            <Text style={[styles.featureTitle, { color: colors.text }]}>Activity</Text>
            <Text style={[styles.featureBody, { color: colors.muted }]}>
              Recent work and updates.
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={signOut}
          disabled={signingOut}
          style={({ pressed }) => [
            styles.signOutButton,
            { borderColor: colors.border, opacity: pressed || signingOut ? 0.65 : 1 },
          ]}>
          {signingOut ? (
            <ActivityIndicator color={colors.muted} />
          ) : (
            <Text style={[styles.signOutText, { color: colors.muted }]}>Sign out</Text>
          )}
        </Pressable>
        {email ? <Text style={[styles.accountEmail, { color: colors.muted }]}>{email}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 12, paddingBottom: 42, gap: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 42, height: 42 },
  brandName: { fontSize: 15, fontWeight: '800', letterSpacing: 2.2 },
  brandCaption: { fontSize: 8, fontWeight: '700', letterSpacing: 1.1, marginTop: 2 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 15, fontWeight: '700' },
  intro: { gap: 7, marginTop: 12 },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase' },
  title: { fontSize: 29, lineHeight: 36, fontWeight: '800', letterSpacing: -0.8 },
  subtitle: { fontSize: 14, lineHeight: 21 },
  heroCard: { borderWidth: 1, borderRadius: 24, padding: 22, gap: 10 },
  heroIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 5 },
  heroIconText: { fontSize: 25, fontWeight: '700' },
  cardEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  heroTitle: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  body: { fontSize: 13, lineHeight: 20 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, paddingTop: 15, marginTop: 7 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 12, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: -10 },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  sectionHint: { fontSize: 11, fontWeight: '600' },
  grid: { flexDirection: 'row', gap: 12 },
  featureCard: { flex: 1, minHeight: 150, borderWidth: 1, borderRadius: 20, padding: 16, gap: 9 },
  featureIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  featureIconText: { fontSize: 17, fontWeight: '700' },
  featureTitle: { fontSize: 14, fontWeight: '700' },
  featureBody: { fontSize: 11, lineHeight: 16 },
  signOutButton: { minHeight: 46, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  signOutText: { fontSize: 13, fontWeight: '700' },
  accountEmail: { fontSize: 11, textAlign: 'center', marginTop: -16 },
});
