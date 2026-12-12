import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import Head from 'expo-router/head';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { appAlert, isDialogOpen } from '@/components/app-dialog';
import { PipPeekCard } from '@/components/auth/auth-ui';
import { DotGrid } from '@/components/dot-grid';
import { GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { LoadingDots } from '@/components/loading/loading-dots';
import { usePip } from '@/components/pip/use-pip';
import { VoicePickerSheet } from '@/components/voice/voice-picker-sheet';
import { useAppearancePreferences, type ThemePreference } from '@/context/appearance-preferences';
import { deleteAccount } from '@/lib/account';
import { authClient } from '@/lib/auth-client';
import { deleteAllHistory, fetchRemoteHistory } from '@/lib/chat-history';
import { CODE_MODES, saveCodeMode, savedCodeMode, type CodeMode } from '@/lib/code/task';
import { FREE_MODELS, setModelChoice, useModelChoice } from '@/lib/jarvis-models';
import { passwordHint, passwordOk } from '@/lib/password-rules';
import { ABOUT_YOU_MAX, REPLY_LANGUAGES, setPreference, usePreferences, type ResponseStyle } from '@/lib/preferences';
import { fetchProfile } from '@/lib/profile';
import { TONES, accentName, useSpeakingVoice } from '@/lib/speaking-voice';
import { fetchUsage, formatTimeLeft, type Usage } from '@/lib/usage';
import { FONT, usePipColors } from '@/theme/pip';

type SectionId = 'account' | 'general' | 'appearance' | 'chat' | 'code' | 'voice' | 'data' | 'usage' | 'about';
const SECTIONS: { id: SectionId; label: string; detail: string }[] = [
  { id: 'account', label: 'Account', detail: 'Profile, password, log out' },
  { id: 'general', label: 'General', detail: 'Where Jarvis opens, sending, reply language' },
  { id: 'appearance', label: 'Appearance', detail: 'Light or dark' },
  { id: 'chat', label: 'Jarvis Chat', detail: 'Model, about you, reply length' },
  { id: 'code', label: 'Jarvis Code', detail: 'Permission mode' },
  { id: 'voice', label: 'Voice', detail: 'Jarvis’s voice' },
  { id: 'data', label: 'Your data', detail: 'Export or delete your chats' },
  { id: 'usage', label: 'Usage', detail: 'Your 5-hour budget' },
  { id: 'about', label: 'About', detail: 'Version, terms, privacy' },
];

const THEME_CHOICES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];
const STYLE_CHOICES: { id: ResponseStyle; label: string }[] = [
  { id: 'concise', label: 'Concise' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'detailed', label: 'Detailed' },
];

/** Settings: sections listed on the left (wide screens) or as a list that opens each one (phones) */
export default function SettingsScreen() {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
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
  const [profile, setProfile] = useState<{ name: string; avatar: string | null; cover: string | null }>({ name: '', avatar: null, cover: null });

  // wide: the section list beside the open section; phones: the list, or one section
  const wide = width >= 960;
  const [section, setSection] = useState<SectionId | null>(null);
  const shown: SectionId | null = wide ? (section ?? 'account') : section;

  // the Settings window takes keyboard focus when it opens (web), starting on its × button
  const closeRef = useRef<{ focus?: () => void } | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !wide) return;
    // after the window has appeared (focusing during the opening click or fade doesn't stick)
    const timer = setTimeout(() => closeRef.current?.focus?.(), 50);
    return () => clearTimeout(timer);
  }, [wide]);

  // Escape closes the Settings window (web)
  useEffect(() => {
    if (Platform.OS !== 'web' || !wide) return;
    const onKey = (event: KeyboardEvent) => {
      // a confirm dialog or the voice picker takes Escape first
      if (event.key !== 'Escape' || voicePickerOpen || isDialogOpen()) return;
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
  const card = [styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')];
  const cardWidth = wide ? 380 : Math.min(width - 32, 560);

  const accountCard = (
    <PipPeekCard pip={pip} width={wide ? Math.min(cardWidth, 520) : cardWidth} cardStyle={styles.accountCard}>
      <View style={[styles.cover, { backgroundColor: c.field }]}>
        {profile.cover ? <Image source={{ uri: profile.cover }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
      </View>
      <View style={styles.accountBody}>
        <View style={[styles.avatar, { backgroundColor: c.ink, borderColor: c.card }]}>
          <Text style={[styles.avatarInitial, { color: c.buttonText }]}>{((profile.name || email).trim()[0] ?? 'J').toUpperCase()}</Text>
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

  const sessionButtons = (
    <View style={styles.section}>
      <Pressable
        accessibilityRole="button"
        disabled={signingOut}
        onPress={confirmSignOut}
        style={({ pressed }) => [
          styles.logout,
          { backgroundColor: c.card, borderColor: c.rim },
          glassSurface(glass, c.card, dark),
          pressed && (glass === 'none' ? styles.pressed : glassPressed),
        ]}>
        <GlassBackdrop mode={glass} dark={dark} />
        <Text style={[styles.logoutLabel, { color: c.error }]}>Log out</Text>
        {signingOut ? <LoadingDots color={c.error} /> : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Permanently deletes your account and everything in it"
        disabled={deleting || signingOut}
        onPress={confirmDeleteAccount}
        style={({ pressed }) => [styles.logout, { backgroundColor: c.dangerFill, borderColor: c.errorRim }, pressed && styles.pressed]}>
        {deleting ? <LoadingDots color={c.error} /> : null}
        <Text style={[styles.logoutLabel, { color: c.error }]}>{deleting ? 'Deleting your account…' : 'Delete account'}</Text>
      </Pressable>
    </View>
  );

  const pane = (id: SectionId): ReactNode => {
    switch (id) {
      case 'account':
        return (
          <>
            {wide ? accountCard : null}
            <Card title="Password">
              <ChangePassword />
            </Card>
            {sessionButtons}
          </>
        );
      case 'general':
        return (
          <Card>
            <Title detail="Where Jarvis opens when you start a visit. You can switch any time in the sidebar.">Open Jarvis in</Title>
            <Segments
              label="Open Jarvis in"
              value={prefs.defaultWorkspace}
              choices={[
                { id: 'chat', label: 'Jarvis Chat' },
                { id: 'code', label: 'Jarvis Code' },
              ]}
              onChange={(next) => setPreference('defaultWorkspace', next)}
            />
            <Divider />
            <Title detail="On a keyboard. With Enter, Shift+Enter adds a new line; with ⌘ or Ctrl+Enter, Enter adds a new line.">Send messages with</Title>
            <Segments
              label="Send messages with"
              value={prefs.sendWith}
              choices={[
                { id: 'enter', label: 'Enter' },
                { id: 'modEnter', label: Platform.OS === 'web' && /Mac/.test(navigator.platform) ? '⌘ Enter' : 'Ctrl Enter' },
              ]}
              onChange={(next) => setPreference('sendWith', next)}
            />
            <Divider />
            <Title detail="Jarvis replies in this language unless you ask for another. Voice mode follows Jarvis's voice instead.">Reply language</Title>
            <Chips
              label="Reply language"
              value={prefs.replyLanguage}
              choices={[{ id: '', label: 'Same as mine' }, ...REPLY_LANGUAGES.map((language) => ({ id: language, label: language }))]}
              onChange={(next) => setPreference('replyLanguage', next)}
            />
          </Card>
        );
      case 'appearance':
        return (
          <Card>
            <Title detail="System follows your device's light or dark mode.">Theme</Title>
            <Segments label="Theme" value={theme} choices={THEME_CHOICES} onChange={(next) => void chooseTheme(next)} />
          </Card>
        );
      case 'chat':
        return (
          <>
            <Card>
              <Title detail="Auto picks a free model for each message. You can also change it in the message box.">Model</Title>
              <Chips
                label="Model"
                value={modelChoice.mode === 'auto' ? 'auto' : modelChoice.modelId}
                choices={[{ id: 'auto', label: 'Auto' }, ...FREE_MODELS.map((model) => ({ id: model.id, label: model.name }))]}
                onChange={(next) =>
                  setModelChoice(next === 'auto' ? { mode: 'auto', modelId: modelChoice.modelId } : { mode: 'manual', modelId: next })
                }
              />
            </Card>
            <Card>
              <Title detail="How long and detailed Jarvis's replies are, in Jarvis Chat (and Jarvis Code when no folder is open).">Reply length</Title>
              <Segments label="Reply length" value={prefs.responseStyle} choices={STYLE_CHOICES} onChange={(next) => setPreference('responseStyle', next)} />
            </Card>
            <Card>
              {/* keyed: shows the saved text again once your settings load from this device */}
              <AboutYou key={prefs.aboutYou} initial={prefs.aboutYou} />
            </Card>
          </>
        );
      case 'code':
        return <CodeModeCard />;
      case 'voice':
        return (
          <Card>
            <View style={styles.infoRow}>
              <View style={styles.flexCopy}>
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
            <Text style={[styles.rowDetail, { color: c.muted }]}>Used when Jarvis talks back in voice mode. You can hear each voice before choosing.</Text>
          </Card>
        );
      case 'data':
        return <YourData userId={userId} />;
      case 'usage':
        return <UsageCard />;
      case 'about':
        return (
          <Card>
            <View style={styles.infoRow}>
              <Text style={[styles.rowTitle, { color: c.ink }]}>Version</Text>
              <Text style={[styles.mono, { color: c.muted }]}>{version}</Text>
            </View>
            <Divider />
            {(
              [
                ['Privacy Policy', '/privacy'],
                ['Terms of Use', '/terms'],
              ] as const
            ).map(([label, href]) => (
              <Pressable key={href} accessibilityRole="link" onPress={() => router.push(href)} style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}>
                <Text style={[styles.rowTitle, { color: c.ink }]}>{label}</Text>
                <Text style={[styles.rowValue, { color: c.muted }]}>›</Text>
              </Pressable>
            ))}
          </Card>
        );
    }
  };

  const sectionList = (
    <View accessibilityRole="menu" style={wide ? styles.sideList : [card, styles.phoneList]}>
      {!wide ? <GlassBackdrop mode={glass} dark={dark} /> : null}
      {SECTIONS.map((item) => {
        const selected = wide && shown === item.id;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="menuitem"
            accessibilityState={{ selected }}
            onPress={() => setSection(item.id)}
            style={(state) => [
              styles.sectionRow,
              selected && { backgroundColor: c.field },
              (state as { hovered?: boolean }).hovered && !selected && { backgroundColor: c.field },
              state.pressed && styles.pressed,
            ]}>
            <View style={styles.flexCopy}>
              <Text style={[styles.sectionLabel, { color: c.ink }]}>{item.label}</Text>
              {!wide ? <Text style={[styles.rowDetail, { color: c.muted }]}>{item.detail}</Text> : null}
            </View>
            {!wide ? <Text style={[styles.rowValue, { color: c.muted }]}>›</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );

  const title = !wide && shown ? SECTIONS.find((item) => item.id === shown)?.label ?? 'Settings' : 'Settings';

  // wide screens: a window over the app (like a dialog), closed with ×, Escape or a click outside it
  if (wide) {
    return (
      <View style={styles.modalScreen}>
        <Head>
          <title>Settings · JarvisAI</title>
        </Head>
        <VoicePickerSheet visible={voicePickerOpen} onClose={() => setVoicePickerOpen(false)} />
        {/* a click outside closes it; not a separate stop for keyboards or screen readers, the × button is */}
        <Pressable accessible={false} focusable={false} aria-hidden onPress={goBack} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View
          accessibilityViewIsModal
          aria-modal
          role="dialog"
          aria-label="Settings"
          style={[styles.modalCard, { width: Math.min(width - 64, 1080), height: Math.min(height - 64, 820), backgroundColor: c.page, borderColor: c.rim }]}>
          <View style={[styles.modalHeader, { borderColor: c.rim }]}>
            <Text accessibilityRole="header" style={[styles.headerTitle, { color: c.ink }]}>
              Settings
            </Text>
            <Pressable
              ref={closeRef as never}
              accessibilityRole="button"
              accessibilityLabel="Close Settings"
              onPress={goBack}
              style={(state) => [styles.closeButton, (state as { hovered?: boolean }).hovered && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
              <Text style={[styles.closeIcon, { color: c.ink }]}>×</Text>
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <ScrollView style={[styles.modalSide, { borderColor: c.rim }]} contentContainerStyle={styles.modalSideContent}>
              {sectionList}
            </ScrollView>
            <ScrollView key={shown ?? 'none'} style={styles.modalPane} contentContainerStyle={styles.modalPaneContent} keyboardShouldPersistTaps="handled">
              {shown ? pane(shown) : null}
            </ScrollView>
          </View>
        </View>
      </View>
    );
  }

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
          accessibilityLabel={!wide && section ? 'Back to Settings' : 'Go back'}
          hitSlop={10}
          onPress={goBack}
          style={({ pressed }) => [
            styles.backButton,
            { backgroundColor: c.card, borderColor: c.rim },
            glassSurface(glass, c.card, dark),
            pressed && (glass === 'none' ? styles.pressed : glassPressed),
          ]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text style={[styles.backIcon, { color: c.ink }]}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[styles.headerTitle, { color: c.ink }]}>
          {title}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        key={wide ? 'wide' : (shown ?? 'list')}
        contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 20) + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {wide ? (
          <View style={[styles.columns, { width: Math.min(width - 64, 1040) }]}>
            <View style={styles.sideColumn}>{sectionList}</View>
            <View style={styles.paneColumn}>{shown ? pane(shown) : null}</View>
          </View>
        ) : (
          <View style={{ width: cardWidth, alignSelf: 'center', gap: 22 }}>
            {shown ? (
              pane(shown)
            ) : (
              <>
                {accountCard}
                {sectionList}
              </>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// ---- building blocks (outside the screen, so typing in a field never remounts it)

function Card({ title, children }: { title?: string; children: ReactNode }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  return (
    <View style={styles.section}>
      {title ? <Text style={[styles.caption, { color: c.muted }]}>{title}</Text> : null}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')]}>
        <GlassBackdrop mode={glass} dark={dark} />
        {children}
      </View>
    </View>
  );
}

type Choice<T extends string> = { id: T; label: string };

/** One choice of a few, side by side */
function Segments<T extends string>({ value, choices, onChange, label }: { value: T; choices: Choice<T>[]; onChange: (id: T) => void; label: string }) {
  const c = usePipColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segments, { backgroundColor: c.field, borderColor: c.fieldRim }]}>
      {choices.map((choice) => {
        const selected = value === choice.id;
        return (
          <Pressable
            key={choice.id}
            accessibilityRole="radio"
            accessibilityLabel={choice.label}
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            onPress={() => onChange(choice.id)}
            style={({ pressed }) => [styles.segment, selected && { backgroundColor: c.ink }, pressed && !selected && styles.pressed]}>
            <Text style={[styles.segmentLabel, { color: selected ? c.buttonText : c.muted }]}>{choice.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One choice of many, wrapping onto more lines */
function Chips({ value, choices, onChange, label }: { value: string; choices: Choice<string>[]; onChange: (id: string) => void; label: string }) {
  const c = usePipColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
      {choices.map((choice) => {
        const selected = value === choice.id;
        return (
          <Pressable
            key={choice.id}
            accessibilityRole="radio"
            accessibilityLabel={choice.label}
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            onPress={() => onChange(choice.id)}
            style={({ pressed }) => [
              styles.chip,
              { borderColor: selected ? c.ink : c.fieldRim, backgroundColor: selected ? c.ink : c.field },
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.chipLabel, { color: selected ? c.buttonText : c.ink }]}>{choice.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Title({ children, detail }: { children: string; detail?: string }) {
  const c = usePipColors();
  return (
    <View style={styles.titleBlock}>
      <Text style={[styles.rowTitle, { color: c.ink }]}>{children}</Text>
      {detail ? <Text style={[styles.rowDetail, { color: c.muted }]}>{detail}</Text> : null}
    </View>
  );
}

function Divider() {
  const c = usePipColors();
  return <View style={[styles.divider, { backgroundColor: c.rim }]} />;
}

/** Account → Password: the current password, then the new one twice (signs out your other devices) */
function ChangePassword() {
  const c = usePipColors();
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
    <View style={styles.fieldBlock}>
      <Text style={[styles.fieldLabel, { color: c.muted }]}>{label}</Text>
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
    <>
      <Text style={[styles.rowDetail, { color: c.muted }]}>
        If you signed up with Google, GitHub or Facebook, your account has no password to change.
      </Text>
      {field('Current password', current, setCurrent, 'current-password')}
      {field('New password', next, setNext, 'new-password')}
      {next && !passwordOk(next) ? <Text style={[styles.rowDetail, { color: c.muted }]}>{passwordHint(next)}</Text> : null}
      {field('New password again', again, setAgain, 'new-password')}
      {mismatch ? <Text style={[styles.rowDetail, { color: c.error }]}>The new passwords don&apos;t match.</Text> : null}
      {message ? (
        <Text accessibilityRole="alert" style={[styles.rowDetail, { color: message.error ? c.error : c.success }]}>
          {message.text}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready }}
        disabled={!ready}
        onPress={() => void submit()}
        style={({ pressed }) => [styles.editButton, { backgroundColor: c.button, opacity: ready ? 1 : 0.45 }, pressed && styles.pressed]}>
        {busy ? <LoadingDots color={c.buttonText} /> : <Text style={[styles.editLabel, { color: c.buttonText }]}>Change password</Text>}
      </Pressable>
    </>
  );
}

/** Jarvis Chat → About you: sent with every message so Jarvis can tailor replies */
function AboutYou({ initial }: { initial: string }) {
  const c = usePipColors();
  const [draft, setDraft] = useState(initial);
  const changed = draft.trim() !== initial.trim();
  return (
    <>
      <View style={styles.titleBlock}>
        <Text style={[styles.rowTitle, { color: c.ink }]}>About you</Text>
        <Text style={[styles.rowDetail, { color: c.muted }]}>
          What Jarvis should know in every chat, such as your work, your level of experience or how you like answers. Sent with your messages to the AI
          service, in Jarvis Chat (and Jarvis Code when no folder is open). A project&apos;s instructions are added after this.
        </Text>
      </View>
      <TextInput
        accessibilityLabel="About you"
        value={draft}
        onChangeText={(text) => {
          setDraft(text);
        }}
        multiline
        maxLength={ABOUT_YOU_MAX}
        placeholder="For example: I'm a nursing student. Explain medical terms simply."
        placeholderTextColor={c.faint}
        style={[styles.input, styles.textArea, { color: c.ink, backgroundColor: c.field, borderColor: c.fieldRim }]}
      />
      <View style={styles.infoRow}>
        <Text style={[styles.rowDetail, { color: c.muted }]}>{changed ? `${draft.length} / ${ABOUT_YOU_MAX}` : initial ? 'Saved' : `${draft.length} / ${ABOUT_YOU_MAX}`}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !changed }}
          disabled={!changed}
          onPress={() => {
            setPreference('aboutYou', draft.trim());
          }}
          style={({ pressed }) => [styles.changeButton, { backgroundColor: c.button, borderColor: c.button, opacity: changed ? 1 : 0.45 }, pressed && styles.pressed]}>
          <Text style={[styles.editLabel, { color: c.buttonText }]}>Save</Text>
        </Pressable>
      </View>
    </>
  );
}

/** Jarvis Code → the permission mode a session starts in (Shift+Tab still switches it in the message box) */
function CodeModeCard() {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const [mode, setMode] = useState<CodeMode>(savedCodeMode);
  return (
    <View style={styles.section}>
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')]}>
        <GlassBackdrop mode={glass} dark={dark} />
        <View style={styles.titleBlock}>
          <Text style={[styles.rowTitle, { color: c.ink }]}>Permission mode</Text>
          <Text style={[styles.rowDetail, { color: c.muted }]}>
            How much Jarvis asks before changing files in your project folder. Every mode stays inside the folder and never opens secret files such as
            .env.
          </Text>
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="Permission mode" style={styles.optionList}>
          {CODE_MODES.map((option) => {
            const selected = mode === option.id;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                aria-checked={selected}
                onPress={() => {
                  setMode(option.id);
                  saveCodeMode(option.id);
                }}
                style={({ pressed }) => [styles.option, { borderColor: selected ? c.ink : c.fieldRim, backgroundColor: c.field }, pressed && styles.pressed]}>
                <View style={[styles.radio, { borderColor: selected ? c.ink : c.faint }]}>
                  {selected ? <View style={[styles.radioDot, { backgroundColor: c.ink }]} /> : null}
                </View>
                <View style={styles.flexCopy}>
                  <Text style={[styles.rowTitle, { color: c.ink }]}>{option.label}</Text>
                  <Text style={[styles.rowDetail, { color: c.muted }]}>{option.detail}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.rowDetail, { color: c.muted }]}>
          Kept in this browser. Project folders open in Chrome or Edge on a computer, or in the desktop app.
        </Text>
      </View>
    </View>
  );
}

/** Your data → export every chat as a JSON file, or delete them all */
function YourData({ userId }: { userId: string | null }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const [exporting, setExporting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);

  const exportChats = async () => {
    setExporting(true);
    setNote(null);
    try {
      const chats = await fetchRemoteHistory();
      const file = JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          chats: chats.map((chat) => ({
            title: chat.title,
            workspace: chat.mode ?? 'chat',
            createdAt: chat.createdAt,
            updatedAt: chat.updatedAt,
            messages: chat.messages.map((turn) => ({ role: turn.role, content: turn.content })),
          })),
        },
        null,
        2,
      );
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `jarvis-chats-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        await Share.share({ title: 'Jarvis chats', message: file });
      }
      setNote({ text: `Exported ${chats.length} chat${chats.length === 1 ? '' : 's'}.`, error: false });
    } catch (error) {
      setNote({ text: error instanceof Error ? error.message : 'Your chats could not be exported.', error: true });
    } finally {
      setExporting(false);
    }
  };

  const confirmDeleteAll = () =>
    appAlert('Delete all chats?', 'This permanently deletes every chat in your account, on every device. Projects and the Library stay. It can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete all chats',
        style: 'destructive',
        onPress: () => {
          if (!userId) return;
          setClearing(true);
          setNote(null);
          void deleteAllHistory(userId)
            .then(() => setNote({ text: 'All your chats were deleted.', error: false }))
            .catch((error: unknown) => setNote({ text: error instanceof Error ? error.message : 'Your chats were not deleted.', error: true }))
            .finally(() => setClearing(false));
        },
      },
    ]);

  return (
    <View style={styles.section}>
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')]}>
        <GlassBackdrop mode={glass} dark={dark} />
        <Text style={[styles.rowDetail, { color: c.muted }]}>
          Chats, projects and the Library are saved to your account and on this device. Temporary chats are never saved. Messages are sent to the AI
          service for replies, and voice to Groq for transcription. Your chats are not used to train models.
        </Text>
        <View style={[styles.divider, { backgroundColor: c.rim }]} />
        <View style={styles.infoRow}>
          <View style={styles.flexCopy}>
            <Text style={[styles.rowTitle, { color: c.ink }]}>Export all chats</Text>
            <Text style={[styles.rowDetail, { color: c.muted }]}>A JSON file with every chat&apos;s title and messages.</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={exporting}
            onPress={() => void exportChats()}
            style={({ pressed }) => [styles.changeButton, { backgroundColor: c.field, borderColor: c.fieldRim }, pressed && styles.pressed]}>
            {exporting ? <LoadingDots color={c.ink} /> : <Text style={[styles.editLabel, { color: c.ink }]}>Export</Text>}
          </Pressable>
        </View>
        <View style={[styles.divider, { backgroundColor: c.rim }]} />
        <View style={styles.infoRow}>
          <View style={styles.flexCopy}>
            <Text style={[styles.rowTitle, { color: c.ink }]}>Delete all chats</Text>
            <Text style={[styles.rowDetail, { color: c.muted }]}>On every device. Projects and the Library stay.</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={clearing || !userId}
            onPress={confirmDeleteAll}
            style={({ pressed }) => [styles.changeButton, { backgroundColor: c.dangerFill, borderColor: c.errorRim }, pressed && styles.pressed]}>
            {clearing ? <LoadingDots color={c.error} /> : <Text style={[styles.editLabel, { color: c.error }]}>Delete</Text>}
          </Pressable>
        </View>
        {note ? (
          <Text accessibilityRole="alert" style={[styles.rowDetail, { color: note.error ? c.error : c.success }]}>
            {note.text}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Usage → how much of the 5-hour budget is left, refreshed every 10 seconds while open */
function UsageCard() {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const [usage, setUsage] = useState<Usage | 'unavailable' | null>(null);
  useEffect(() => {
    let active = true;
    const load = () => void fetchUsage().then((result) => active && setUsage(result ?? 'unavailable'));
    load();
    const timer = setInterval(load, 10_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const left = usage && usage !== 'unavailable' ? Math.max(0, 1 - usage.used / usage.cap) : null;
  // empty while loading or unavailable, never a misleading full bar
  const percent = left === null ? 0 : Math.round(left * 100);
  return (
    <View style={styles.section}>
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')]}>
        <GlassBackdrop mode={glass} dark={dark} />
        <View style={styles.infoRow}>
          <Text style={[styles.rowTitle, { color: c.ink }]}>Left in this window</Text>
          <Text style={[styles.mono, { color: c.muted }]}>{left === null ? (usage === null ? '…' : '—') : `${percent}%`}</Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityValue={left === null ? { text: usage === null ? 'Loading' : 'Unavailable' } : { min: 0, max: 100, now: percent }}
          style={[styles.meter, { backgroundColor: c.field, borderColor: c.fieldRim }]}>
          <View style={[styles.meterFill, { width: `${percent}%`, backgroundColor: percent <= 10 ? c.error : c.ink }]} />
        </View>
        <Text style={[styles.rowDetail, { color: c.muted }]}>
          {usage === 'unavailable'
            ? 'Usage isn’t available right now.'
            : usage?.resetsAt
              ? `Resets in ${formatTimeLeft(usage.resetsAt)}. Chat, Code and voice share one budget.`
              : 'The budget resets 5 hours after your first message. Chat, Code and voice share it.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  modalScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  modalCard: { borderWidth: 1, borderRadius: 14, overflow: 'hidden', boxShadow: '0 24px 64px rgba(0,0,0,0.35)' },
  modalHeader: { height: 56, paddingLeft: 20, paddingRight: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1 },
  closeButton: { width: 44, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  closeIcon: { fontSize: 26, lineHeight: 28 },
  modalBody: { flex: 1, flexDirection: 'row', minHeight: 0 },
  modalSide: { width: 240, flexGrow: 0, borderRightWidth: 1 },
  modalSideContent: { padding: 12 },
  modalPane: { flex: 1 },
  modalPaneContent: { padding: 24, gap: 22, paddingTop: 40 },
  header: { minHeight: 58, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontSize: 30, lineHeight: 32, marginTop: -3 },
  headerTitle: { fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  headerSpacer: { width: 44, height: 44 },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 4 },
  columns: { alignSelf: 'center', flexDirection: 'row', alignItems: 'flex-start', gap: 32, paddingTop: 12 },
  sideColumn: { width: 220 },
  paneColumn: { flex: 1, minWidth: 0, gap: 22, paddingTop: 24 },
  sideList: { gap: 2 },
  phoneList: { padding: 6, gap: 0 },
  sectionRow: { minHeight: 44, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionLabel: { fontFamily: FONT.medium, fontSize: 15 },
  accountCard: { padding: 0, overflow: 'hidden' },
  cover: { height: 96, overflow: 'hidden' },
  accountBody: { paddingHorizontal: 22, paddingBottom: 22, marginTop: -36, gap: 4 },
  editButton: { alignSelf: 'flex-start', minHeight: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
  editLabel: { fontFamily: FONT.medium, fontSize: 14 },
  caption: { fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 0.4, marginLeft: 6 },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  avatarInitial: { fontFamily: FONT.medium, fontSize: 26 },
  accountName: { fontFamily: FONT.medium, fontSize: 18, letterSpacing: -0.3 },
  accountMeta: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  section: { gap: 8 },
  card: { borderWidth: 1, borderRadius: 16, borderCurve: 'continuous', padding: 20, gap: 12 },
  titleBlock: { gap: 4 },
  rowTitle: { fontFamily: FONT.medium, fontSize: 16 },
  rowDetail: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  rowValue: { fontFamily: FONT.regular, fontSize: 16 },
  mono: { fontFamily: FONT.medium, fontSize: 13, fontVariant: ['tabular-nums'] },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 24, padding: 4 },
  segment: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentLabel: { fontFamily: FONT.medium, fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, justifyContent: 'center' },
  chipLabel: { fontFamily: FONT.medium, fontSize: 13 },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 32 },
  listRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  flexCopy: { flex: 1, minWidth: 0, gap: 2 },
  divider: { height: 1, marginVertical: 4 },
  logout: { height: 56, borderRadius: 28, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  logoutLabel: { fontFamily: FONT.medium, fontSize: 16 },
  pressed: { opacity: 0.7 },
  changeButton: { minHeight: 40, minWidth: 80, borderRadius: 20, borderWidth: 1, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center' },
  fieldBlock: { gap: 6 },
  fieldLabel: { fontFamily: FONT.medium, fontSize: 13 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontFamily: FONT.regular, fontSize: 15 },
  textArea: { minHeight: 120, paddingTop: 10, paddingBottom: 10, textAlignVertical: 'top' },
  optionList: { gap: 8 },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 44 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  radioDot: { width: 8, height: 8, borderRadius: 4 },
  meter: { height: 10, borderRadius: 5, borderWidth: 1, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 5 },
});
