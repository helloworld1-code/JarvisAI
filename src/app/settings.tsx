import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStableColorScheme } from '@/components/auth/auth-ui';
import { GlassSurface } from '@/components/glass-surface';
import {
  ACCENT_CHOICES,
  useAppearancePreferences,
  type AccentPreference,
  type ThemePreference,
} from '@/context/appearance-preferences';
import { supabase } from '@/lib/supabase';

const THEME_CHOICES: { id: ThemePreference; label: string; icon: string }[] = [
  { id: 'system', label: 'System', icon: '◉' },
  { id: 'light', label: 'Light', icon: '☼' },
  { id: 'dark', label: 'Dark', icon: '◐' },
];

function withAlpha(hex: string, alpha: number) {
  const normalized = hex.replace('#', '');
  const value = Number.parseInt(normalized, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export default function SettingsScreen() {
  const dark = useStableColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const { theme, accent, accentTokens, setTheme, setAccent } = useAppearancePreferences();
  const [email, setEmail] = useState('');
  const [signingOut, setSigningOut] = useState(false);

  const palette = useMemo(
    () =>
      dark
        ? {
            background: '#080A11',
            surface: '#171A24',
            text: '#F5F6FA',
            secondary: '#B3B8C7',
            tertiary: '#82899B',
            border: 'rgba(255,255,255,0.14)',
            separator: 'rgba(255,255,255,0.11)',
            selectionTrack: 'rgba(255,255,255,0.08)',
            shadow: '#000000',
            danger: '#FF8D98',
          }
        : {
            background: '#F4F6FC',
            surface: '#FFFFFF',
            text: '#171923',
            secondary: '#62697A',
            tertiary: '#858B9A',
            border: 'rgba(32,43,76,0.12)',
            separator: 'rgba(32,43,76,0.10)',
            selectionTrack: 'rgba(32,43,76,0.07)',
            shadow: '#273858',
            danger: '#B83243',
          },
    [dark],
  );

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setEmail(data.session?.user.email ?? '');
    });
    return () => {
      active = false;
    };
  }, []);

  const chooseTheme = useCallback(
    async (nextTheme: ThemePreference) => {
      const saved = await setTheme(nextTheme);
      if (!saved) Alert.alert('Appearance', 'Your choice could not be saved on this device.');
    },
    [setTheme],
  );

  const chooseAccent = useCallback(
    async (nextAccent: AccentPreference) => {
      const saved = await setAccent(nextAccent);
      if (!saved) Alert.alert('Accent color', 'Your choice could not be saved on this device.');
    },
    [setAccent],
  );

  const performSignOut = useCallback(async () => {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      setSigningOut(false);
      Alert.alert('Could not log out', error.message);
      return;
    }
    router.replace('/login');
  }, []);

  const confirmSignOut = useCallback(() => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Log out of Jarvis?')) {
        void performSignOut();
      }
      return;
    }
    Alert.alert('Log out?', 'You can sign in again at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void performSignOut() },
    ]);
  }, [performSignOut]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.background }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View
          style={[
            styles.glow,
            styles.glowTop,
            { backgroundColor: withAlpha(accentTokens.accent, dark ? 0.18 : 0.12) },
          ]}
        />
        <View
          style={[
            styles.glow,
            styles.glowLower,
            { backgroundColor: withAlpha(accentTokens.accent, dark ? 0.11 : 0.08) },
          ]}
        />
      </View>

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          onPress={goBack}
          style={({ pressed }) => [styles.backButtonPressable, pressed && styles.pressed]}>
          <GlassSurface
            dark={dark}
            accent={accentTokens.accent}
            fallbackColor={palette.surface}
            style={styles.backButton}>
            <Text style={[styles.backIcon, { color: palette.text }]}>‹</Text>
          </GlassSurface>
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 20 },
        ]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <Text style={[styles.sectionEyebrow, { color: palette.tertiary }]}>ACCOUNT</Text>
          <GlassSurface
            dark={dark}
            accent={accentTokens.accent}
            fallbackColor={palette.surface}
            style={styles.accountCard}>
            <View style={styles.accountRow}>
              <View style={[styles.avatar, { backgroundColor: accentTokens.soft }]}>
                <Text style={[styles.avatarInitial, { color: accentTokens.text }]}>
                  {(email.trim()[0] ?? 'J').toUpperCase()}
                </Text>
              </View>
              <View style={styles.accountCopy}>
                <Text style={[styles.accountName, { color: palette.text }]} numberOfLines={1}>
                  {email || 'Your Jarvis account'}
                </Text>
                <Text style={[styles.accountCaption, { color: palette.secondary }]}>Signed in</Text>
              </View>
            </View>
          </GlassSurface>

          <Text style={[styles.sectionEyebrow, styles.appearanceLabel, { color: palette.tertiary }]}>
            APPEARANCE
          </Text>
          <GlassSurface
            dark={dark}
            accent={accentTokens.accent}
            fallbackColor={palette.surface}
            style={styles.appearanceCard}>
            <View style={styles.settingHeading}>
              <Text style={[styles.settingTitle, { color: palette.text }]}>Theme</Text>
              <Text style={[styles.settingSubtitle, { color: palette.secondary }]}>Use the look that feels right</Text>
            </View>
            <View style={[styles.themePicker, { backgroundColor: palette.selectionTrack }]}>
              {THEME_CHOICES.map((choice) => {
                const selected = theme === choice.id;
                return (
                  <Pressable
                    key={choice.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${choice.label} appearance`}
                    accessibilityState={{ selected }}
                    onPress={() => void chooseTheme(choice.id)}
                    style={({ pressed }) => [
                      styles.themeOption,
                      selected && { backgroundColor: accentTokens.soft },
                      pressed && styles.pressed,
                    ]}>
                    <Text style={[styles.themeIcon, { color: selected ? accentTokens.text : palette.secondary }]}>
                      {choice.icon}
                    </Text>
                    <Text
                      style={[
                        styles.themeLabel,
                        { color: selected ? accentTokens.text : palette.secondary },
                        selected && styles.themeLabelSelected,
                      ]}>
                      {choice.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.separator, { backgroundColor: palette.separator }]} />

            <View style={styles.settingHeading}>
              <Text style={[styles.settingTitle, { color: palette.text }]}>Accent color</Text>
              <Text style={[styles.settingSubtitle, { color: palette.secondary }]}>Choose Jarvis’s highlight color</Text>
            </View>
            <View style={styles.accentPicker}>
              {ACCENT_CHOICES.map((choice) => {
                const selected = accent === choice.id;
                return (
                  <Pressable
                    key={choice.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${choice.label} accent color`}
                    accessibilityState={{ selected }}
                    onPress={() => void chooseAccent(choice.id)}
                    style={({ pressed }) => [styles.accentOption, pressed && styles.pressed]}>
                    <View
                      style={[
                        styles.accentRing,
                        { borderColor: selected ? choice.swatch : 'transparent' },
                      ]}>
                      <View style={[styles.accentSwatch, { backgroundColor: choice.swatch }]} />
                    </View>
                    <Text
                      style={[
                        styles.accentLabel,
                        { color: selected ? palette.text : palette.secondary },
                        selected && styles.accentLabelSelected,
                      ]}>
                      {choice.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </GlassSurface>
          <Text style={[styles.footnote, { color: palette.tertiary }]}>
            Theme and accent choices apply throughout Jarvis and stay on this device.
          </Text>

          <Text style={[styles.sectionEyebrow, styles.accountActionsLabel, { color: palette.tertiary }]}>
            ACCOUNT ACTIONS
          </Text>
          <GlassSurface
            dark={dark}
            accent={accentTokens.accent}
            fallbackColor={palette.surface}
            style={styles.logoutCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Log out"
              disabled={signingOut}
              onPress={confirmSignOut}
              style={({ pressed }) => [styles.logoutRow, pressed && styles.pressed]}>
              <View style={[styles.logoutIcon, { backgroundColor: withAlpha(palette.danger, 0.12) }]}>
                <Text style={[styles.logoutIconText, { color: palette.danger }]}>↗</Text>
              </View>
              <Text style={[styles.logoutLabel, { color: palette.danger }]}>Log out</Text>
              {signingOut ? <ActivityIndicator color={palette.danger} /> : null}
            </Pressable>
          </GlassSurface>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  glow: { position: 'absolute', width: 310, height: 310, borderRadius: 155 },
  glowTop: { top: -155, right: -108 },
  glowLower: { top: 360, left: -220, width: 360, height: 360, borderRadius: 180 },
  header: {
    minHeight: 58,
    paddingHorizontal: 20,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonPressable: { width: 38, height: 38, borderRadius: 19 },
  backIcon: { fontSize: 31, lineHeight: 34, fontWeight: '400', marginTop: -3 },
  headerTitle: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3 },
  headerSpacer: { width: 38, height: 38 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 20 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  sectionEyebrow: { fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 1.35, marginLeft: 8, marginBottom: 10 },
  accountCard: { paddingHorizontal: 16, paddingVertical: 14, borderRadius: 23 },
  accountRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 13 },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 18, fontWeight: '700' },
  accountCopy: { flex: 1, minWidth: 0, gap: 4 },
  accountName: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  accountCaption: { fontSize: 12, lineHeight: 16 },
  appearanceLabel: { marginTop: 26 },
  appearanceCard: { paddingHorizontal: 17, paddingTop: 18, paddingBottom: 17, borderRadius: 25 },
  settingHeading: { gap: 4 },
  settingTitle: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  settingSubtitle: { fontSize: 12, lineHeight: 17 },
  themePicker: { flexDirection: 'row', gap: 5, padding: 4, borderRadius: 16, marginTop: 14 },
  themeOption: { flex: 1, minHeight: 54, borderRadius: 13, alignItems: 'center', justifyContent: 'center', gap: 3 },
  themeIcon: { fontSize: 15, lineHeight: 18 },
  themeLabel: { fontSize: 11, lineHeight: 15, fontWeight: '500' },
  themeLabelSelected: { fontWeight: '700' },
  separator: { height: StyleSheet.hairlineWidth, marginVertical: 19 },
  accentPicker: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 14 },
  accentOption: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 2, borderRadius: 14 },
  accentRing: { width: 42, height: 42, borderWidth: 2, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  accentSwatch: { width: 29, height: 29, borderRadius: 15 },
  accentLabel: { fontSize: 11, lineHeight: 15, fontWeight: '500' },
  accentLabelSelected: { fontWeight: '700' },
  footnote: { fontSize: 11, lineHeight: 17, marginHorizontal: 9, marginTop: 10 },
  accountActionsLabel: { marginTop: 26 },
  logoutCard: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 21 },
  logoutRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 2 },
  logoutIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  logoutIconText: { fontSize: 17, lineHeight: 20, fontWeight: '700', transform: [{ rotate: '45deg' }] },
  logoutLabel: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  pressed: { opacity: 0.72 },
});
