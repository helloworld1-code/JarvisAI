import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStableColorScheme } from '@/components/auth/auth-ui';

type NavigationItem = 'New Chat' | 'Chat History' | 'Projects' | 'Library' | 'Settings';

export default function HomeScreen() {
  const dark = useStableColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [message, setMessage] = useState('');
  const inputRef = useRef<TextInput>(null);
  const drawerProgress = useRef(new Animated.Value(0)).current;

  const colors = useMemo(
    () => ({
      background: dark ? '#000000' : '#F7F8FC',
      surface: dark ? '#101116' : '#FFFFFF',
      surfaceElevated: dark ? '#191B23' : '#FFFFFF',
      composer: dark ? '#191B23' : '#FFFFFF',
      primaryText: dark ? '#F2F3F8' : '#171923',
      secondaryText: dark ? '#A0A5B5' : '#73798A',
      tertiaryText: dark ? '#73798B' : '#969BA9',
      accent: dark ? '#91A4FF' : '#4169E8',
      accentSoft: dark ? '#222B49' : '#EAF0FF',
      accentText: dark ? '#D5DDFF' : '#3155C5',
      icon: dark ? '#C8CBDA' : '#555D70',
      border: dark ? '#292C36' : '#E7E9F0',
      scrim: 'rgba(0,0,0,0.58)',
      sendDisabled: dark ? '#303342' : '#E6E9F2',
      sendDisabledIcon: dark ? '#898FA5' : '#A2A8B8',
      shadow: dark ? '#000000' : '#18213A',
    }),
    [dark],
  );

  useEffect(() => {
    if (drawerOpen) {
      Animated.timing(drawerProgress, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }).start();
    } else {
      drawerProgress.setValue(0);
    }
  }, [drawerOpen, drawerProgress]);

  const startNewChat = () => {
    setMessage('');
    setDrawerOpen(false);
    Keyboard.dismiss();
  };

  const chooseNavigation = (item: NavigationItem) => {
    if (item === 'New Chat') {
      startNewChat();
      return;
    }
    setDrawerOpen(false);
    Alert.alert(item, 'This section is not available yet.');
  };

  const chooseQuickAction = (prompt: string) => {
    setMessage(prompt);
    inputRef.current?.focus();
  };

  const sendMessage = () => {
    if (!message.trim()) return;
    Alert.alert('Jarvis', 'Chat messaging will be available when the conversation service is connected.');
  };

  const drawerWidth = Math.min(328, Math.max(280, width - 48));

  const icon = (name: string, fallback: string, color = colors.icon, size = 21) => {
    const androidNames: Record<string, string> = {
      'line.3.horizontal': 'menu',
      'square.and.pencil': 'edit',
      'clock.arrow.circlepath': 'history',
      'books.vertical': 'library_books',
      'gearshape': 'settings',
      'xmark': 'close',
      'photo': 'image',
      'pencil': 'edit',
      'globe': 'public',
      'arrow.up': 'arrow_upward',
      'plus': 'add',
      'mic': 'mic',
      'folder': 'folder',
    };

    return (
      <SymbolView
        name={{ ios: name, android: androidNames[name] ?? name, web: androidNames[name] ?? name }}
        fallback={<Text style={{ color, fontSize: size, lineHeight: size + 2 }}>{fallback}</Text>}
        tintColor={color}
        size={size}
      />
    );
  };

  const navRow = (item: NavigationItem, symbol: string, fallback: string, active = false) => (
    <Pressable
      key={item}
      accessibilityRole="button"
      accessibilityLabel={item}
      accessibilityState={{ selected: active }}
      onPress={() => chooseNavigation(item)}
      style={({ pressed }) => [
        styles.navigationItem,
        active && { backgroundColor: colors.accentSoft },
        pressed && styles.pressed,
      ]}>
      <View style={styles.navigationIcon}>
        {icon(symbol, fallback, active ? colors.accentText : colors.icon, 19)}
      </View>
      <Text
        style={[
          styles.navigationLabel,
          { color: active ? colors.accentText : colors.primaryText, fontWeight: active ? '600' : '500' },
        ]}>
        {item}
      </Text>
      {active ? <View style={[styles.activeIndicator, { backgroundColor: colors.accent }]} /> : null}
    </Pressable>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}>
        <View style={[styles.headerSafeArea, { paddingTop: insets.top }]}>
          <View style={styles.header}>
            <View style={styles.headerLeading}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open navigation"
                hitSlop={8}
                onPress={() => setDrawerOpen(true)}
                style={({ pressed }) => [
                  styles.headerButton,
                  { backgroundColor: colors.surface },
                  pressed && styles.pressed,
                ]}>
                {icon('line.3.horizontal', '☰', colors.icon, 20)}
              </Pressable>
              <View style={styles.brand}>
                <Image
                  source={require('../../../assets/images/jarvis-logo.png')}
                  style={styles.logo}
                  contentFit="contain"
                  accessibilityLabel="Jarvis logo"
                />
                <Text style={[styles.brandName, { color: colors.primaryText }]}>Jarvis</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Start a new chat"
              hitSlop={8}
              onPress={startNewChat}
              style={({ pressed }) => [
                styles.headerButton,
                { backgroundColor: colors.surface },
                pressed && styles.pressed,
              ]}>
              {icon('square.and.pencil', '↗', colors.icon, 19)}
            </Pressable>
          </View>
        </View>

        <ScrollView
          style={styles.contentScroll}
          contentContainerStyle={styles.contentContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.welcomeArea}>
            <View style={[styles.welcomeMark, { backgroundColor: colors.accentSoft }]}>
              <Image
                source={require('../../../assets/images/jarvis-logo.png')}
                style={styles.welcomeLogo}
                contentFit="contain"
                accessibilityLabel="Jarvis"
              />
            </View>
            <Text style={[styles.eyebrow, { color: colors.accent }]}>YOUR AI WORKSPACE</Text>
            <Text style={[styles.heading, { color: colors.primaryText }]}>
              What can I help you with?
            </Text>
            <Text style={[styles.subtitle, { color: colors.secondaryText }]}>
              Ask a question, explore an idea, or get something done.
            </Text>
          </View>

          <View style={styles.actionsSection}>
            <Text style={[styles.sectionLabel, { color: colors.tertiaryText }]}>GET STARTED</Text>
            <View style={styles.quickActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create an image"
                onPress={() => chooseQuickAction('Create an image: ')}
                style={({ pressed }) => [
                  styles.quickAction,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  pressed && styles.pressed,
                ]}>
                <View style={[styles.quickActionIcon, { backgroundColor: colors.accentSoft }]}>
                  {icon('photo', '▧', colors.accentText, 19)}
                </View>
                <Text style={[styles.quickActionText, { color: colors.primaryText }]}>Create an image</Text>
                {icon('chevron.right', '›', colors.tertiaryText, 15)}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Write or edit"
                onPress={() => chooseQuickAction('Help me write or edit: ')}
                style={({ pressed }) => [
                  styles.quickAction,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  pressed && styles.pressed,
                ]}>
                <View style={[styles.quickActionIcon, { backgroundColor: colors.accentSoft }]}>
                  {icon('pencil', '✎', colors.accentText, 19)}
                </View>
                <Text style={[styles.quickActionText, { color: colors.primaryText }]}>Write or edit</Text>
                {icon('chevron.right', '›', colors.tertiaryText, 15)}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Search the web"
                onPress={() => chooseQuickAction('Search the web for: ')}
                style={({ pressed }) => [
                  styles.quickAction,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  pressed && styles.pressed,
                ]}>
                <View style={[styles.quickActionIcon, { backgroundColor: colors.accentSoft }]}>
                  {icon('globe', '◎', colors.accentText, 19)}
                </View>
                <Text style={[styles.quickActionText, { color: colors.primaryText }]}>Search the web</Text>
                {icon('chevron.right', '›', colors.tertiaryText, 15)}
              </Pressable>
            </View>
          </View>
        </ScrollView>

        <View
          style={[
            styles.composerArea,
            {
              paddingBottom: Math.max(insets.bottom, 12) + 8,
              backgroundColor: colors.background,
            },
          ]}>
          <View
            style={[
              styles.composer,
              {
                backgroundColor: colors.composer,
                borderColor: colors.border,
                shadowColor: colors.shadow,
              },
            ]}>
            <TextInput
              ref={inputRef}
              value={message}
              onChangeText={setMessage}
              placeholder="Message Jarvis"
              placeholderTextColor={colors.tertiaryText}
              multiline
              maxLength={4000}
              returnKeyType="send"
              blurOnSubmit
              onSubmitEditing={sendMessage}
              accessibilityLabel="Message Jarvis"
              style={[styles.messageInput, { color: colors.primaryText }]}
            />
            <View style={styles.composerToolbar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Attachments and tools"
                onPress={() => Alert.alert('Attachments', 'File attachments will be available in a future update.')}
                style={({ pressed }) => [styles.composerToolButton, pressed && styles.pressed]}>
                {icon('plus', '+', colors.icon, 22)}
              </Pressable>
              <View style={styles.composerTrailing}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Voice input"
                  onPress={() => Alert.alert('Voice input', 'Voice input will be available in a future update.')}
                  style={({ pressed }) => [styles.composerToolButton, pressed && styles.pressed]}>
                  {icon('mic', '⌁', colors.icon, 20)}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                  accessibilityState={{ disabled: !message.trim() }}
                  disabled={!message.trim()}
                  onPress={sendMessage}
                  style={({ pressed }) => [
                    styles.sendButton,
                    { backgroundColor: message.trim() ? colors.accent : colors.sendDisabled },
                    pressed && styles.pressed,
                  ]}>
                  {icon('arrow.up', '↑', message.trim() ? '#FFFFFF' : colors.sendDisabledIcon, 20)}
                </Pressable>
              </View>
            </View>
          </View>
          <Text style={[styles.disclaimer, { color: colors.tertiaryText }]}>
            Jarvis may make mistakes. Verify important information.
          </Text>
        </View>
      </KeyboardAvoidingView>

      {drawerOpen ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close navigation"
            onPress={() => setDrawerOpen(false)}
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
          />
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.drawer,
              {
                width: drawerWidth,
                backgroundColor: colors.surface,
                shadowColor: colors.shadow,
                paddingTop: insets.top + 12,
                paddingBottom: Math.max(insets.bottom, 12) + 16,
                transform: [
                  {
                    translateX: drawerProgress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-drawerWidth, 0],
                    }),
                  },
                ],
              },
            ]}>
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrand}>
                <Image
                  source={require('../../../assets/images/jarvis-logo.png')}
                  style={styles.drawerLogo}
                  contentFit="contain"
                  accessibilityLabel="Jarvis logo"
                />
                <View>
                  <Text style={[styles.drawerWordmark, { color: colors.primaryText }]}>Jarvis</Text>
                  <Text style={[styles.drawerCaption, { color: colors.secondaryText }]}>Your AI workspace</Text>
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close navigation"
                hitSlop={8}
                onPress={() => setDrawerOpen(false)}
                style={({ pressed }) => [
                  styles.closeButton,
                  { backgroundColor: colors.background },
                  pressed && styles.pressed,
                ]}>
                {icon('xmark', '×', colors.icon, 18)}
              </Pressable>
            </View>

            <Text style={[styles.drawerSectionLabel, { color: colors.tertiaryText }]}>WORKSPACE</Text>
            <View style={styles.primaryNavigation}>
              {navRow('New Chat', 'plus', '+', true)}
              {navRow('Chat History', 'clock.arrow.circlepath', '◴')}
              {navRow('Projects', 'folder', '▱')}
              {navRow('Library', 'books.vertical', '▤')}
            </View>

            <View style={[styles.recentChats, { borderTopColor: colors.border }]}>
              <View style={styles.recentHeader}>
                <Text style={[styles.drawerSectionLabel, { color: colors.tertiaryText }]}>RECENT</Text>
              </View>
              <View style={styles.emptyHistory}>
                <View style={[styles.emptyIcon, { backgroundColor: colors.background }]}>
                  {icon('bubble.left', '◌', colors.tertiaryText, 18)}
                </View>
                <Text style={[styles.emptyTitle, { color: colors.primaryText }]}>No conversations yet</Text>
                <Text style={[styles.emptyDescription, { color: colors.secondaryText }]}>
                  Your recent chats will appear here.
                </Text>
              </View>
            </View>

            <View style={[styles.drawerUtilities, { borderTopColor: colors.border }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => chooseNavigation('Settings')}
                style={({ pressed }) => [styles.navigationItem, pressed && styles.pressed]}>
                <View style={styles.navigationIcon}>
                  {icon('gearshape', '⚙', colors.icon, 19)}
                </View>
                <Text style={[styles.navigationLabel, { color: colors.primaryText }]}>Settings</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerSafeArea: { width: '100%' },
  header: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  headerLeading: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  headerButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 28, height: 28, borderRadius: 8 },
  brandName: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.35 },
  contentScroll: { flex: 1 },
  contentContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 28,
  },
  welcomeArea: { alignItems: 'center', paddingHorizontal: 4, marginBottom: 42 },
  welcomeMark: {
    width: 66,
    height: 66,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  welcomeLogo: { width: 42, height: 42, borderRadius: 12 },
  eyebrow: { fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 1.8, marginBottom: 12 },
  heading: {
    maxWidth: 320,
    textAlign: 'center',
    fontSize: 30,
    lineHeight: 37,
    fontWeight: '700',
    letterSpacing: -0.9,
  },
  subtitle: {
    maxWidth: 300,
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 11,
  },
  actionsSection: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  sectionLabel: { fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 1.3, marginBottom: 12, marginLeft: 3 },
  quickActions: { gap: 9 },
  quickAction: {
    minHeight: 62,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  quickActionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  composerArea: { width: '100%', paddingHorizontal: 16, paddingTop: 12, alignItems: 'center', gap: 9 },
  composer: {
    width: '100%',
    maxWidth: 560,
    minHeight: 112,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    paddingTop: 13,
    paddingBottom: 8,
    justifyContent: 'space-between',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  },
  messageInput: {
    width: '100%',
    minHeight: 34,
    maxHeight: 78,
    fontSize: 16,
    lineHeight: 23,
    padding: 0,
    textAlignVertical: 'top',
  },
  composerToolbar: { width: '100%', height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  composerTrailing: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  composerToolButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  sendButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  disclaimer: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    paddingHorizontal: 17,
    overflow: 'hidden',
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
    shadowOpacity: 0.2,
    shadowRadius: 22,
    shadowOffset: { width: 8, height: 0 },
    elevation: 18,
  },
  drawerHeader: {
    width: '100%',
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 26,
  },
  drawerBrand: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  drawerLogo: { width: 38, height: 38, borderRadius: 11 },
  drawerWordmark: { fontSize: 18, lineHeight: 23, fontWeight: '700', letterSpacing: -0.3 },
  drawerCaption: { fontSize: 11, lineHeight: 16, marginTop: 1 },
  closeButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  drawerSectionLabel: { fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 1.25, marginBottom: 10, marginLeft: 12 },
  primaryNavigation: { width: '100%', gap: 4 },
  navigationItem: {
    minHeight: 48,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    borderRadius: 13,
  },
  navigationIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
  navigationLabel: { flex: 1, fontSize: 14, lineHeight: 20 },
  activeIndicator: { width: 6, height: 6, borderRadius: 3, marginRight: 5 },
  recentChats: { flex: 1, minHeight: 120, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 20, marginTop: 24 },
  recentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  emptyHistory: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingBottom: 16 },
  emptyIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontSize: 13, lineHeight: 19, fontWeight: '600', textAlign: 'center' },
  emptyDescription: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  drawerUtilities: { width: '100%', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  pressed: { opacity: 0.68 },
});
