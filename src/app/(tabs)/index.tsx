import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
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

  const colors = useMemo(
    () => ({
      background: dark ? '#000000' : '#FFFFFF',
      drawer: dark ? '#101218' : '#F7F8FA',
      composer: dark ? '#17191F' : '#F1F2F5',
      primaryText: dark ? '#E1E2ED' : '#171923',
      secondaryText: dark ? '#8D90A0' : '#737784',
      actionText: dark ? '#C3C6D7' : '#4D5362',
      accent: dark ? '#8298FF' : '#4169E8',
      activeBackground: dark ? '#1B2848' : '#EAF0FF',
      activeText: dark ? '#CCD6FF' : '#2F50B7',
      icon: dark ? '#C3C6D7' : '#555B69',
      divider: dark ? '#30333D' : '#E2E5EB',
      scrim: dark ? 'rgba(0,0,0,0.72)' : 'rgba(15,20,35,0.32)',
      sendDisabled: dark ? '#262D40' : '#DCE3F8',
      sendEnabled: dark ? '#8298FF' : '#4169E8',
    }),
    [dark],
  );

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

  const drawerWidth = Math.min(320, Math.max(280, width - 56));
  const drawerProgress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (drawerOpen) {
      Animated.timing(drawerProgress, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    } else {
      drawerProgress.setValue(0);
    }
  }, [drawerOpen, drawerProgress]);

  const icon = (name: string, fallback: string, color = colors.icon, size = 22) => {
    const androidNames: Record<string, string> = {
      'line.3.horizontal': 'menu', 'square.and.pencil': 'edit', 'clock.arrow.circlepath': 'history',
      'books.vertical': 'library_books', 'gearshape': 'settings', 'xmark': 'close',
      'photo': 'image', 'pencil': 'edit', 'globe': 'public', 'arrow.up': 'arrow_upward',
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
      onPress={() => chooseNavigation(item)}
      style={({ pressed }) => [
        styles.navigationItem,
        active && { backgroundColor: colors.activeBackground },
        pressed && styles.pressed,
      ]}>
      {icon(symbol, fallback, active ? colors.activeText : colors.icon, 20)}
      <Text style={[styles.navigationLabel, { color: active ? colors.activeText : colors.primaryText, fontWeight: active ? '600' : '400' }]}>
        {item}
      </Text>
    </Pressable>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}>
        <View style={[styles.topSafeArea, { paddingTop: insets.top }]}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open navigation"
                hitSlop={10}
                onPress={() => setDrawerOpen(true)}
                style={styles.headerIcon}>
                {icon('line.3.horizontal', '☰')}
              </Pressable>
              <Image
                source={require('../../../assets/images/jarvis-logo.png')}
                style={styles.logo}
                contentFit="contain"
                accessibilityLabel="Jarvis logo"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Start new chat"
              hitSlop={10}
              onPress={startNewChat}
              style={styles.headerIcon}>
              {icon('square.and.pencil', '↗')}
            </Pressable>
          </View>
        </View>

        <View style={styles.welcomeArea}>
          <View style={styles.welcomeCopy}>
            <Text style={[styles.heading, { color: colors.primaryText }]}>What's on your mind today?</Text>
            <Text style={[styles.subtitle, { color: colors.secondaryText }]}>
              Your AI workspace. Ready when you are.
            </Text>
          </View>

          <View style={styles.quickActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => chooseQuickAction('Create an image: ')}
              style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
              {icon('photo', '▧', colors.icon, 20)}
              <Text style={[styles.quickActionText, { color: colors.actionText }]}>Create an image</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => chooseQuickAction('Help me write or edit: ')}
              style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
              {icon('pencil', '✎', colors.icon, 20)}
              <Text style={[styles.quickActionText, { color: colors.actionText }]}>Write or edit</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => chooseQuickAction('Search the web for: ')}
              style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
              {icon('globe', '◎', colors.icon, 20)}
              <Text style={[styles.quickActionText, { color: colors.actionText }]}>Search the web</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
          <View style={[styles.composer, { backgroundColor: colors.composer }]}>
            <TextInput
              ref={inputRef}
              value={message}
              onChangeText={setMessage}
              placeholder="Ask Jarvis anything..."
              placeholderTextColor={colors.secondaryText}
              multiline
              maxLength={4000}
              returnKeyType="send"
              blurOnSubmit
              onSubmitEditing={sendMessage}
              accessibilityLabel="Message Jarvis"
              style={[styles.messageInput, { color: colors.primaryText }]}
            />
            <View style={styles.composerActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Attachments and tools"
                onPress={() => Alert.alert('Attachments', 'File attachments will be available in a future update.')}
                style={styles.composerIconButton}>
                {icon('plus', '+', colors.icon, 23)}
              </Pressable>
              <View style={styles.trailingActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Voice input"
                  onPress={() => Alert.alert('Voice input', 'Voice input will be available in a future update.')}
                  style={styles.composerIconButton}>
                  {icon('mic', '⌁', colors.icon, 22)}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                  disabled={!message.trim()}
                  onPress={sendMessage}
                  style={[styles.sendButton, { backgroundColor: message.trim() ? colors.sendEnabled : colors.sendDisabled }]}>
                  {icon('arrow.up', '↑', message.trim() ? '#FFFFFF' : (dark ? '#8D96B5' : '#6C7FB7'), 22)}
                </Pressable>
              </View>
            </View>
          </View>
          <Text style={[styles.disclaimer, { color: colors.secondaryText }]}>
            Jarvis can make mistakes. Check important info.
          </Text>
        </View>
      </KeyboardAvoidingView>

      {drawerOpen && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss navigation"
            onPress={() => setDrawerOpen(false)}
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
          />
          <Animated.View
            accessibilityViewIsModal
            style={[
              styles.drawer,
              {
                width: drawerWidth,
                backgroundColor: colors.drawer,
                transform: [{ translateX: drawerProgress.interpolate({ inputRange: [0, 1], outputRange: [-drawerWidth, 0] }) }],
                paddingTop: insets.top + 54,
                paddingBottom: Math.max(insets.bottom, 12) + 20,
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
                <Text style={[styles.drawerWordmark, { color: colors.primaryText }]}>Jarvis</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close navigation"
                hitSlop={10}
                onPress={() => setDrawerOpen(false)}
                style={styles.closeButton}>
                {icon('xmark', '×', colors.icon, 22)}
              </Pressable>
            </View>

            <View style={styles.primaryNavigation}>
              {navRow('New Chat', 'plus', '+', true)}
              {navRow('Chat History', 'clock.arrow.circlepath', '◴')}
              {navRow('Projects', 'folder', '▱')}
              {navRow('Library', 'books.vertical', '▤')}
            </View>

            <View style={[styles.recentChats, { borderTopColor: colors.divider }]}>
              <Text style={[styles.recentHeading, { color: colors.secondaryText }]}>RECENT CHATS</Text>
              <View style={styles.emptyHistory}>
                <Text style={[styles.emptyTitle, { color: colors.primaryText }]}>No conversations yet</Text>
                <Text style={[styles.emptyDescription, { color: colors.secondaryText }]}>
                  Start a new chat and find it here.
                </Text>
              </View>
            </View>

            <View style={[styles.drawerUtilities, { borderTopColor: colors.divider }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => chooseNavigation('Settings')}
                style={({ pressed }) => [styles.navigationItem, pressed && styles.pressed]}>
                {icon('gearshape', '⚙', colors.icon, 20)}
                <Text style={[styles.navigationLabel, { color: colors.primaryText }]}>Settings</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topSafeArea: { width: '100%' },
  header: { height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 12, paddingRight: 16 },
  headerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 32, height: 32, borderRadius: 8 },
  welcomeArea: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingBottom: 14, gap: 32 },
  welcomeCopy: { width: '100%', maxWidth: 342, alignItems: 'center', gap: 12 },
  heading: { width: '100%', maxWidth: 310, textAlign: 'center', fontSize: 28, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  subtitle: { width: '100%', textAlign: 'center', fontSize: 14, lineHeight: 20 },
  quickActions: { width: 244, gap: 0 },
  quickAction: { height: 48, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16 },
  quickActionText: { fontSize: 15, lineHeight: 22 },
  composerArea: { width: '100%', paddingHorizontal: 16, paddingTop: 20, alignItems: 'center', gap: 12 },
  composer: { width: '100%', minHeight: 112, borderRadius: 24, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8, justifyContent: 'space-between' },
  messageInput: { width: '100%', minHeight: 32, maxHeight: 72, fontSize: 16, lineHeight: 23, padding: 0, textAlignVertical: 'top' },
  composerActions: { width: '100%', height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  trailingActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  composerIconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  disclaimer: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, paddingHorizontal: 16, overflow: 'hidden' },
  drawerHeader: { width: '100%', height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  drawerBrand: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  drawerLogo: { width: 32, height: 32, borderRadius: 8 },
  drawerWordmark: { fontSize: 20, lineHeight: 29, fontWeight: '700' },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  primaryNavigation: { width: '100%', gap: 4 },
  navigationItem: { height: 48, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, borderRadius: 12 },
  navigationLabel: { fontSize: 15, lineHeight: 22 },
  recentChats: { flex: 1, minHeight: 100, borderTopWidth: 0, paddingTop: 12, paddingHorizontal: 14, marginTop: 20 },
  recentHeading: { fontSize: 11, lineHeight: 16, fontWeight: '500', letterSpacing: 0.2 },
  emptyHistory: { marginTop: 16, gap: 6 },
  emptyTitle: { fontSize: 13, lineHeight: 20 },
  emptyDescription: { fontSize: 12, lineHeight: 18 },
  drawerUtilities: { width: '100%', borderTopWidth: 1, paddingTop: 17 },
  pressed: { opacity: 0.68 },
});
