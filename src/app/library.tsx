import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import Head from 'expo-router/head';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Surface as GlassSurface } from '@/components/pip-surface';
import { FONT, usePipColors, useStableColorScheme } from '@/theme/pip';
import { useSavedReplies } from '@/context/saved-replies';
import { markdownToPlainText } from '@/lib/markdown-text';
import { requestOpenChat } from '@/lib/open-chat-request';
import type { SavedReply } from '@/lib/saved-replies';

function formatSavedDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function LibraryScreen() {
  const dark = useStableColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const pc = usePipColors();
  const accentTokens = { accent: pc.ink };
  const { replies, removeReply, refresh } = useSavedReplies();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const palette = {
    background: pc.page,
    surface: pc.card,
    text: pc.ink,
    secondary: pc.muted,
    tertiary: pc.faint,
    field: pc.field,
    border: pc.rim,
    danger: pc.error,
  };

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const items = useMemo(() => {
    const prepared = replies.map((reply) => ({ reply, text: markdownToPlainText(reply.content) }));
    const needle = query.trim().toLowerCase();
    if (!needle) return prepared;
    return prepared.filter(
      ({ reply, text }) => text.toLowerCase().includes(needle) || reply.conversationTitle.toLowerCase().includes(needle),
    );
  }, [replies, query]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const openChat = (reply: SavedReply) => {
    if (!reply.conversationId) return;
    goBack();
    requestOpenChat(reply.conversationId);
  };

  const copy = async (reply: SavedReply, text: string) => {
    const ok = await Clipboard.setStringAsync(text);
    if (!ok) return;
    setCopied(reply.sourceKey);
    setTimeout(() => setCopied((current) => (current === reply.sourceKey ? null : current)), 1600);
  };

  const share = async (text: string) => {
    try {
      await Share.share({ message: text, title: 'Jarvis reply' });
    } catch {
      Alert.alert('Share unavailable', 'Jarvis could not open the share menu.');
    }
  };

  const confirmRemove = (reply: SavedReply) => {
    const remove = () => removeReply(reply.sourceKey);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Remove this reply from your Library? The chat stays in your history.')) remove();
      return;
    }
    Alert.alert('Remove from Library?', 'The chat itself stays in your history.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: remove },
    ]);
  };

  return (
    <View style={[styles.screen, { backgroundColor: palette.background, experimental_backgroundImage: pc.glow }]}>
      <Head>
        <title>Library · JarvisAI</title>
      </Head>

      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          onPress={goBack}
          style={({ pressed }) => [styles.backButtonPressable, pressed && styles.pressed]}>
          <GlassSurface dark={dark} accent={accentTokens.accent} fallbackColor={palette.surface} style={styles.backButton}>
            <Text style={[styles.backIcon, { color: palette.text }]}>‹</Text>
          </GlassSurface>
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Library</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 20) + 20 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search saved replies"
            placeholderTextColor={palette.tertiary}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            accessibilityLabel="Search saved replies"
            style={[styles.search, { color: palette.text, backgroundColor: palette.field, borderColor: palette.border }]}
          />
          <Text style={[styles.sectionEyebrow, { color: palette.tertiary }]}>
            {query.trim() ? `${items.length} OF ${replies.length} SAVED` : `${replies.length} SAVED`}
          </Text>

          {replies.length === 0 ? (
            <GlassSurface dark={dark} accent={accentTokens.accent} fallbackColor={palette.surface} style={styles.emptyCard}>
              <Text style={[styles.emptyTitle, { color: palette.text }]}>Nothing saved yet</Text>
              <Text style={[styles.emptyBody, { color: palette.secondary }]}>
                Tap the bookmark under any Jarvis reply to keep it here. Saved replies sync to your account on all your devices.
              </Text>
            </GlassSurface>
          ) : items.length === 0 ? (
            <Text style={[styles.emptyBody, styles.noMatches, { color: palette.secondary }]}>No saved replies match “{query.trim()}”.</Text>
          ) : (
            items.map(({ reply, text }) => {
              const isExpanded = expanded === reply.sourceKey;
              const isCopied = copied === reply.sourceKey;
              return (
                <GlassSurface
                  key={reply.sourceKey}
                  dark={dark}
                  accent={accentTokens.accent}
                  fallbackColor={palette.surface}
                  style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text numberOfLines={1} style={[styles.cardTitle, { color: palette.text }]}>
                      {reply.conversationTitle || 'Saved reply'}
                    </Text>
                    <Text style={[styles.cardDate, { color: palette.tertiary }]}>{formatSavedDate(reply.createdAt)}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isExpanded ? 'Show less' : 'Show the whole reply'}
                    onPress={() => setExpanded(isExpanded ? null : reply.sourceKey)}>
                    <Text numberOfLines={isExpanded ? undefined : 5} style={[styles.cardBody, { color: palette.secondary }]}>
                      {text}
                    </Text>
                    <Text style={[styles.moreLink, { color: accentTokens.accent }]}>{isExpanded ? 'Show less' : 'Show more'}</Text>
                  </Pressable>
                  <View style={[styles.cardActions, { borderTopColor: palette.border }]}>
                    {reply.conversationId ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openChat(reply)}
                        style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
                        <Text style={[styles.actionLabel, styles.primaryAction, { color: accentTokens.accent }]}>Open chat</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void copy(reply, text)}
                      style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
                      <Text style={[styles.actionLabel, { color: palette.secondary }]}>{isCopied ? 'Copied' : 'Copy'}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void share(text)}
                      style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
                      <Text style={[styles.actionLabel, { color: palette.secondary }]}>Share</Text>
                    </Pressable>
                    <View style={styles.actionSpacer} />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Remove from Library"
                      onPress={() => confirmRemove(reply)}
                      style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}>
                      <Text style={[styles.actionLabel, { color: palette.danger }]}>Remove</Text>
                    </Pressable>
                  </View>
                </GlassSurface>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: 'hidden' },
  header: { minHeight: 58, paddingHorizontal: 20, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  backButtonPressable: { width: 38, height: 38, borderRadius: 19 },
  backIcon: { fontFamily: FONT.regular, fontSize: 31, lineHeight: 34, marginTop: -3 },
  headerTitle: { fontFamily: FONT.medium, fontSize: 18, lineHeight: 24, letterSpacing: -0.3 },
  headerSpacer: { width: 38, height: 38 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 12 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: 12 },
  search: { fontFamily: FONT.regular, height: 46, borderRadius: 23, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 18, fontSize: 15 },
  sectionEyebrow: { fontFamily: FONT.medium, fontSize: 10, lineHeight: 14, letterSpacing: 1.35, marginLeft: 8, marginTop: 4 },
  emptyCard: { padding: 20, borderRadius: 23, gap: 6 },
  emptyTitle: { fontFamily: FONT.medium, fontSize: 16 },
  emptyBody: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
  noMatches: { textAlign: 'center', marginTop: 20 },
  card: { paddingTop: 16, paddingHorizontal: 16, borderRadius: 23 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  cardTitle: { fontFamily: FONT.medium, flex: 1, fontSize: 15, letterSpacing: -0.2 },
  cardDate: { fontFamily: FONT.regular, fontSize: 12 },
  cardBody: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 21 },
  moreLink: { fontFamily: FONT.medium, fontSize: 13, marginTop: 6 },
  cardActions: { flexDirection: 'row', alignItems: 'center', marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  actionButton: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  actionLabel: { fontFamily: FONT.medium, fontSize: 14 },
  primaryAction: { fontWeight: '600' },
  actionSpacer: { flex: 1 },
  pressed: { opacity: 0.7 },
});
