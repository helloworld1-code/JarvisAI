import Constants from 'expo-constants';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { ChevronRight, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Head from '@/components/page-head';
import { appAlert, isDialogOpen } from '@/components/app-dialog';
import { DotGrid } from '@/components/dot-grid';
import { usePip } from '@/components/pip/use-pip';
import { ScreenTopBar } from '@/components/screen-top-bar';
import { AboutYou } from '@/components/settings/about-you';
import { ChangePassword } from '@/components/settings/change-password';
import { CodeModeSetting } from '@/components/settings/code-mode-setting';
import { ProfileCard, type ProfileSummary } from '@/components/settings/profile-card';
import { SettingsBlock, SettingsPageTitle, SettingsRow, SettingsSection, useSettingsCompact } from '@/components/settings/settings-section';
import { ThemeTiles } from '@/components/settings/theme-tiles';
import { UsageSetting } from '@/components/settings/usage-setting';
import { YourData } from '@/components/settings/your-data';
import { Button } from '@/components/ui/button';
import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select, isSelectOpen } from '@/components/ui/select';
import { VoicePickerSheet } from '@/components/voice/voice-picker-sheet';
import { useAppearancePreferences, type ThemePreference } from '@/context/appearance-preferences';
import { deleteAccount } from '@/lib/account';
import { authClient } from '@/lib/auth-client';
import { FREE_MODELS, setModelChoice, useModelChoice } from '@/lib/jarvis-models';
import { REPLY_LANGUAGES, setPreference, usePreferences, type ResponseStyle } from '@/lib/preferences';
import { fetchProfile } from '@/lib/profile';
import { TONES, accentName, useSpeakingVoice } from '@/lib/speaking-voice';
import { FONT, usePipColors } from '@/theme/pip';

type SectionId = 'account' | 'general' | 'appearance' | 'chat' | 'code' | 'voice' | 'data' | 'usage' | 'about';
const SECTIONS: { id: SectionId; label: string; detail: string }[] = [
  { id: 'account', label: 'Account', detail: 'Password' },
  { id: 'general', label: 'General', detail: 'Where Jarvis opens, sending, reply language' },
  { id: 'appearance', label: 'Appearance', detail: 'Light or dark' },
  { id: 'chat', label: 'Jarvis Chat', detail: 'Model, about you, reply length' },
  { id: 'code', label: 'Jarvis Code', detail: 'Permission mode' },
  { id: 'voice', label: 'Voice', detail: 'Jarvis’s voice' },
  { id: 'data', label: 'Your data', detail: 'Export or delete your chats' },
  { id: 'usage', label: 'Usage', detail: 'Your usage budget' },
  { id: 'about', label: 'About', detail: 'Version, terms, privacy' },
];

const STYLE_CHOICES: { id: ResponseStyle; label: string }[] = [
  { id: 'concise', label: 'Concise' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'detailed', label: 'Detailed' },
];

// the Settings window on wide screens: at most 960 wide, a 180 tab column, and a content column of at most 680
const WINDOW_MAX_WIDTH = 960;
const TAB_COLUMN = 180;
const CONTENT_MAX = 680;
const CONTENT_PADDING = 32;

/** Settings: a window with tabs on the left (wide screens), or a list that opens each section (phones) */
export default function SettingsScreen() {
  const c = usePipColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = useSettingsCompact();
  const pip = usePip();
  const { theme, setTheme } = useAppearancePreferences();
  const { data: session } = authClient.useSession();
  const email = session?.user.email ?? '';
  const userId = session?.user.id ?? null;
  const prefs = usePreferences();
  const modelChoice = useModelChoice();
  const speakingVoice = useSpeakingVoice();
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [profile, setProfile] = useState<ProfileSummary>({ name: '', avatar: null, cover: null });

  // wide: the tabs beside the open section; phones: the list, or one section. /settings?section=usage opens that
  // section first (the "/" commands /theme and /usage)
  const wide = width >= 960;
  const { section: askedFor } = useLocalSearchParams<{ section?: string }>();
  const [section, setSection] = useState<SectionId | null>(() => SECTIONS.find((item) => item.id === askedFor)?.id ?? null);
  const shown: SectionId | null = wide ? (section ?? 'account') : section;

  const windowWidth = Math.min(width - 64, WINDOW_MAX_WIDTH);
  // the content column's width, measured once it is laid out (the profile card fills it)
  const [columnWidth, setColumnWidth] = useState(Math.min(CONTENT_MAX, windowWidth - TAB_COLUMN - CONTENT_PADDING * 2));
  const phoneWidth = Math.min(width - 32, 560);

  // Web, wide: opened straight from the address bar (or reloaded), Settings has no screen under it. Put the home
  // screen beneath it, so the chat shows dimmed behind the window and closing it lands there. Signed in only: a
  // signed-out visit is sent to the sign-in page instead.
  const placedHome = useRef(false);
  const signedIn = Boolean(session);
  useEffect(() => {
    if (Platform.OS !== 'web' || !wide || !signedIn || placedHome.current) return;
    placedHome.current = true;
    if (router.canGoBack()) return;
    // go to the home screen, then open Settings over it, keeping the section asked for
    const query = askedFor ? `?section=${encodeURIComponent(askedFor)}` : '';
    router.replace('/');
    setTimeout(() => router.push(`/settings${query}` as never), 0);
  }, [wide, signedIn, askedFor]);

  // the Settings window takes keyboard focus when it opens (web), starting on its × button
  const closeRef = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !wide) return;
    // after the window has appeared (focusing during the opening click or fade doesn't stick)
    const timer = setTimeout(() => (closeRef.current as unknown as { focus?: () => void } | null)?.focus?.(), 50);
    return () => clearTimeout(timer);
  }, [wide]);

  // Escape closes the Settings window (web)
  useEffect(() => {
    if (Platform.OS !== 'web' || !wide) return;
    const onKey = (event: KeyboardEvent) => {
      // a confirm dialog, the voice picker or an open select takes Escape first
      if (event.key !== 'Escape' || voicePickerOpen || isDialogOpen() || isSelectOpen()) return;
      if (router.canGoBack()) router.back();
      else router.replace('/');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wide, voicePickerOpen]);

  // Android's back button closes an open section before leaving Settings
  useEffect(() => {
    if (wide || !section) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSection(null);
      return true;
    });
    return () => subscription.remove();
  }, [wide, section]);

  // iPhone: with a section open, a swipe from the edge would leave Settings altogether; the back button goes to the list
  const navigation = useNavigation();
  useEffect(() => {
    if (Platform.OS === 'ios') navigation.setOptions({ gestureEnabled: !section });
  }, [navigation, section]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void fetchProfile()
        .then((loaded) => {
          if (active) setProfile({ name: loaded.fullName, avatar: loaded.avatarUrl, cover: loaded.coverUrl });
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );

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

  const confirmSignOut = () =>
    appAlert('Log out?', 'Your chats stay saved to your account. You can sign in again at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void performSignOut() },
    ]);

  const confirmDeleteAccount = () =>
    appAlert(
      'Delete your account?',
      'This permanently deletes your account and everything in it, on every device: chats, projects, saved replies, your profile and photos. It can’t be undone.',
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

  const goBack = () => {
    if (!wide && section) {
      setSection(null);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const version = Constants.expoConfig?.version ?? '1.0.0';
  // buttons hug their text on wide screens; on phones they are large and fill the row
  const buttonSize = compact ? 'lg' : 'md';
  const sendKey = Platform.OS === 'web' && typeof navigator !== 'undefined' && /Mac/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter';

  const profileCard = (cardWidth: number) => <ProfileCard width={cardWidth} profile={profile} email={email} compact={compact} />;

  const pane = (id: SectionId): ReactNode => {
    switch (id) {
      case 'account':
        return (
          <>
            {wide ? (
              <SettingsSection bare title="Profile">
                {profileCard(columnWidth)}
              </SettingsSection>
            ) : null}
            <SettingsSection title="Password">
              <ChangePassword />
            </SettingsSection>
            {/* the danger zone, always last (on phones it is the Settings list's own last group instead) */}
            {wide ? (
              <SettingsSection title="Log out and delete">
                <SettingsRow label="Log out" description="Your chats stay saved to your account. You can sign in again at any time.">
                  <Button label="Log out" size={buttonSize} fullWidth={compact} loading={signingOut} disabled={deleting} onPress={confirmSignOut} />
                </SettingsRow>
                <SettingsRow label="Delete account" description="Permanently deletes your account and everything in it, on every device.">
                  <Button
                    label={deleting ? 'Deleting your account…' : 'Delete account'}
                    variant="destructive"
                    size={buttonSize}
                    fullWidth={compact}
                    loading={deleting}
                    disabled={signingOut}
                    accessibilityHint="Permanently deletes your account and everything in it"
                    onPress={confirmDeleteAccount}
                  />
                </SettingsRow>
              </SettingsSection>
            ) : null}
          </>
        );
      case 'general':
        return (
          <SettingsSection title="General">
            <SettingsRow label="Open Jarvis in" description="Where Jarvis opens when you start a visit. You can switch any time in the sidebar.">
              <SegmentedControl
                label="Open Jarvis in"
                stretch={compact}
                value={prefs.defaultWorkspace}
                choices={[
                  { id: 'chat', label: 'Jarvis Chat' },
                  { id: 'code', label: 'Jarvis Code' },
                ]}
                onChange={(next) => setPreference('defaultWorkspace', next)}
              />
            </SettingsRow>
            <SettingsRow
              label="Send messages with"
              description="On a keyboard. With Enter, Shift+Enter adds a new line; with ⌘ or Ctrl+Enter, Enter adds a new line.">
              <SegmentedControl
                label="Send messages with"
                stretch={compact}
                value={prefs.sendWith}
                choices={[
                  { id: 'enter', label: 'Enter' },
                  { id: 'modEnter', label: sendKey },
                ]}
                onChange={(next) => setPreference('sendWith', next)}
              />
            </SettingsRow>
            <SettingsRow
              label="Reply language"
              description="Jarvis replies in this language unless you ask for another. Voice mode follows Jarvis's voice instead.">
              <Select
                label="Reply language"
                fullWidth={compact}
                value={prefs.replyLanguage}
                options={[{ id: '', label: 'Same as mine' }, ...REPLY_LANGUAGES.map((language) => ({ id: language, label: language }))]}
                onChange={(next) => setPreference('replyLanguage', next)}
              />
            </SettingsRow>
          </SettingsSection>
        );
      case 'appearance':
        return (
          <SettingsSection title="Theme" description="System follows your device's light or dark mode.">
            <SettingsBlock>
              <ThemeTiles value={theme} stretch={compact} onChange={(next) => void chooseTheme(next)} />
            </SettingsBlock>
          </SettingsSection>
        );
      case 'chat':
        return (
          <>
            <SettingsSection title="Jarvis Chat">
              <SettingsRow label="Model" description="Auto picks a free model for each message. You can also change it in the message box.">
                <Select
                  label="Model"
                  fullWidth={compact}
                  value={modelChoice.mode === 'auto' ? 'auto' : modelChoice.modelId}
                  options={[{ id: 'auto', label: 'Auto' }, ...FREE_MODELS.map((model) => ({ id: model.id, label: model.name }))]}
                  onChange={(next) =>
                    setModelChoice(next === 'auto' ? { mode: 'auto', modelId: modelChoice.modelId } : { mode: 'manual', modelId: next })
                  }
                />
              </SettingsRow>
              <SettingsRow
                label="Reply length"
                description="How long and detailed replies are, in Jarvis Chat (and Jarvis Code when no folder is open).">
                <SegmentedControl
                  label="Reply length"
                  stretch={compact}
                  value={prefs.responseStyle}
                  choices={STYLE_CHOICES}
                  onChange={(next) => setPreference('responseStyle', next)}
                />
              </SettingsRow>
            </SettingsSection>
            <SettingsSection title="About you">
              {/* keyed: shows the saved text again once your settings load from this device */}
              <AboutYou key={prefs.aboutYou} initial={prefs.aboutYou} />
            </SettingsSection>
          </>
        );
      case 'code':
        return (
          <SettingsSection
            title="Permission mode"
            description="How much Jarvis asks before changing files in your project folder. Every mode stays inside the folder and never opens secret files such as .env.">
            <CodeModeSetting />
          </SettingsSection>
        );
      case 'voice':
        return (
          <SettingsSection title="Voice">
            <SettingsRow
              label="Jarvis's voice"
              description={`${accentName(speakingVoice.accent)} accent · ${TONES.find((tone) => tone.id === speakingVoice.tone)?.label ?? 'Balanced'} tone. Used when Jarvis talks back in voice mode; you can hear each voice before choosing.`}>
              <Button
                label="Change voice"
                size={buttonSize}
                fullWidth={compact}
                accessibilityLabel="Change Jarvis's voice"
                onPress={() => setVoicePickerOpen(true)}
              />
            </SettingsRow>
          </SettingsSection>
        );
      case 'data':
        return <YourData userId={userId} />;
      case 'usage':
        return <UsageSetting />;
      case 'about':
        return (
          <SettingsSection title="About">
            <SettingsRow label="Version" stackOnPhone={false}>
              <Text style={[styles.value, { color: c.muted }]}>{version}</Text>
            </SettingsRow>
            <SettingsRow label="Terms of Use" description="The rules for using JarvisAI.">
              <Button
                label="Open"
                size={buttonSize}
                fullWidth={compact}
                accessibilityLabel="Open the Terms of Use"
                onPress={() => router.push('/terms')}
              />
            </SettingsRow>
            <SettingsRow label="Privacy Policy" description="What JarvisAI keeps about you and why.">
              <Button
                label="Open"
                size={buttonSize}
                fullWidth={compact}
                accessibilityLabel="Open the Privacy Policy"
                onPress={() => router.push('/privacy')}
              />
            </SettingsRow>
          </SettingsSection>
        );
    }
  };

  // wide screens: a window over the app (like a dialog), closed with ×, Escape or a click outside it
  if (wide) {
    return (
      <View style={styles.modalScreen}>
        <Head>
          <title>Settings · JarvisAI</title>
        </Head>
        <VoicePickerSheet visible={voicePickerOpen} onClose={() => setVoicePickerOpen(false)} />
        {/* the chat shows dimmed behind it; a click outside closes it (not a separate stop for keyboards or screen readers, the × button is) */}
        <Pressable
          accessible={false}
          focusable={false}
          aria-hidden
          onPress={goBack}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
        <View
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label="Settings"
          style={[
            styles.modalCard,
            { width: windowWidth, height: Math.min(height - 64, 820), backgroundColor: c.page, borderColor: c.rim, shadowColor: c.shadow },
          ]}>
          <View style={[styles.modalHeader, { borderColor: c.rim }]}>
            <Text role="heading" style={[styles.headerTitle, { color: c.ink }]}>
              Settings
            </Text>
            <CloseButton ref={closeRef} onPress={goBack} />
          </View>
          <View style={styles.modalBody}>
            <ScrollView style={[styles.tabColumn, { borderColor: c.rim }]} contentContainerStyle={styles.tabColumnContent}>
              <View role="tablist" aria-label="Settings sections" aria-orientation="vertical" style={styles.tabList}>
                {SECTIONS.map((item) => (
                  <SettingsTab key={item.id} label={item.label} selected={shown === item.id} onPress={() => setSection(item.id)} />
                ))}
              </View>
            </ScrollView>
            <ScrollView
              key={shown ?? 'none'}
              style={styles.contentScroll}
              contentContainerStyle={styles.contentScrollInner}
              keyboardShouldPersistTaps="handled">
              <View
                role="tabpanel"
                aria-label={SECTIONS.find((item) => item.id === shown)?.label}
                style={styles.contentColumn}
                onLayout={(event) => {
                  const measured = Math.round(event.nativeEvent.layout.width);
                  if (measured > 0 && measured !== columnWidth) setColumnWidth(measured);
                }}>
                {shown ? pane(shown) : null}
              </View>
            </ScrollView>
          </View>
        </View>
      </View>
    );
  }

  const title = shown ? (SECTIONS.find((item) => item.id === shown)?.label ?? 'Settings') : 'Settings';

  return (
    <View style={[styles.screen, { backgroundColor: c.page, experimental_backgroundImage: c.glow }]}>
      <DotGrid />
      <Head>
        <title>Settings · JarvisAI</title>
      </Head>
      <VoicePickerSheet visible={voicePickerOpen} onClose={() => setVoicePickerOpen(false)} />
      <ScreenTopBar title={title} topInset={insets.top} backLabel={section ? 'Back to Settings' : 'Go back'} onBack={goBack} />

      <ScrollView
        key={shown ?? 'list'}
        contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 20) + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={[styles.phoneColumn, { width: phoneWidth }]}>
          {shown ? (
            // the top bar already names the section, so a section with the same title leaves its heading out
            <SettingsPageTitle value={title}>{pane(shown)}</SettingsPageTitle>
          ) : (
            <>
              {profileCard(phoneWidth)}
              <View style={[styles.phoneList, { backgroundColor: c.card, borderColor: c.rim }]}>
                {SECTIONS.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityHint={item.detail}
                    onPress={() => setSection(item.id)}
                    style={({ pressed }) => [styles.phoneRow, pressed && { backgroundColor: c.field }]}>
                    <View style={styles.phoneRowCopy}>
                      <Text style={[styles.phoneRowLabel, { color: c.ink }]}>{item.label}</Text>
                      <Text style={[styles.phoneRowDetail, { color: c.muted }]}>{item.detail}</Text>
                    </View>
                    <ChevronRight size={18} color={c.muted} strokeWidth={1.75} />
                  </Pressable>
                ))}
              </View>
              {/* Log out and Delete account: their own group, last */}
              <View style={[styles.phoneList, { backgroundColor: c.card, borderColor: c.rim }]}>
                <PhoneActionRow
                  label={signingOut ? 'Logging out…' : 'Log out'}
                  hint="Your chats stay saved to your account"
                  disabled={signingOut || deleting}
                  onPress={confirmSignOut}
                />
                <PhoneActionRow
                  label={deleting ? 'Deleting your account…' : 'Delete account'}
                  hint="Permanently deletes your account and everything in it"
                  destructive
                  disabled={signingOut || deleting}
                  onPress={confirmDeleteAccount}
                />
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

/** One action row in the phone list's last group (Log out, Delete account): a full-width row, red when destructive */
function PhoneActionRow({
  label,
  hint,
  destructive = false,
  disabled,
  onPress,
}: {
  label: string;
  hint: string;
  destructive?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = usePipColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.phoneRow, pressed && { backgroundColor: c.field }, disabled && styles.dimmed]}>
      <Text style={[styles.phoneRowLabel, { color: destructive ? c.error : c.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** The window's × (takes focus when Settings opens on the web) */
function CloseButton({ onPress, ref }: { onPress: () => void; ref: RefObject<ComponentRef<typeof View> | null> }) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      ref={ref}
      role="button"
      aria-label="Close Settings"
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.closeButton,
        (hovered || pressed) && { backgroundColor: c.field },
        pressed && styles.pressed,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <X size={20} color={c.ink} strokeWidth={1.75} />
    </Pressable>
  );
}

/** One text-only tab in the window's left column: 36 tall, filled when open */
function SettingsTab({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      role="tab"
      aria-selected={selected}
      aria-label={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.tab,
        selected ? { backgroundColor: c.field } : (hovered || pressed) && { backgroundColor: c.rim },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Text numberOfLines={1} style={[styles.tabLabel, { color: selected ? c.ink : c.muted }, selected && styles.tabLabelSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  modalScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  modalCard: {
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    overflow: 'hidden',
    shadowOpacity: 0.35,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 24 },
    elevation: 24,
  },
  modalHeader: {
    height: 56,
    paddingLeft: 20,
    paddingRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  closeButton: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  modalBody: { flex: 1, flexDirection: 'row', minHeight: 0 },
  tabColumn: { width: TAB_COLUMN, flexGrow: 0, borderRightWidth: StyleSheet.hairlineWidth },
  tabColumnContent: { padding: 10 },
  tabList: { gap: 2 },
  tab: { height: 36, borderRadius: 8, borderCurve: 'continuous', paddingHorizontal: 10, justifyContent: 'center' },
  tabLabel: { fontFamily: FONT.regular, fontSize: 14 },
  tabLabelSelected: { fontFamily: FONT.medium },
  contentScroll: { flex: 1 },
  contentScrollInner: { padding: CONTENT_PADDING, paddingTop: 28 },
  // left-aligned, at most 680 wide; 36 between sections
  contentColumn: { width: '100%', maxWidth: CONTENT_MAX, gap: 36 },
  headerTitle: { fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 4 },
  phoneColumn: { alignSelf: 'center', gap: 28 },
  phoneList: { borderWidth: 1, borderRadius: 16, borderCurve: 'continuous', padding: 6, overflow: 'hidden' },
  phoneRow: { minHeight: 56, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  phoneRowCopy: { flex: 1, minWidth: 0, gap: 2 },
  phoneRowLabel: { fontFamily: FONT.medium, fontSize: 15 },
  phoneRowDetail: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  value: { fontFamily: FONT.medium, fontSize: 14, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.7 },
  dimmed: { opacity: 0.5 },
});
