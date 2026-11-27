import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator as ImageManipulatorAPI, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { useNetworkState } from 'expo-network';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { createMarkdownIt } from '@ronradtke/react-native-markdown-display';

import { AssistantMarkdown } from '@/components/assistant-markdown';
import { useStableColorScheme } from '@/components/auth/auth-ui';
import { GlassSurface } from '@/components/glass-surface';
import { ProjectEditorSheet, type ProjectDraft } from '@/components/project-editor-sheet';
import { VoiceModeOverlay, type VoiceTurnResult } from '@/components/voice-mode-overlay';
import { useAppearancePreferences } from '@/context/appearance-preferences';
import { useChatHistory } from '@/hooks/use-chat-history';
import { useChatProjects } from '@/hooks/use-chat-projects';
import { createConversationId } from '@/lib/chat-history';
import {
  MAX_VOICE_RECORDING_MS,
  MicrophonePermissionError,
  formatRecordingDuration,
  useVoiceRecorder,
} from '@/hooks/use-voice-recorder';
import { requestJarvisReply, type ChatAttachment, type ChatTurn } from '@/lib/jarvis-chat';
import { transcribeRecording } from '@/lib/jarvis-voice';
import { readPickedTextFile } from '@/lib/read-picked-text';

type NavigationItem = 'New Chat' | 'Chat History' | 'Projects' | 'Library' | 'Settings';
type SavedConversation = { id: string; title: string; messages: ChatTurn[]; projectId?: string | null };
const MASCOT_FRAME_SIZE = 236;
const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const replyTextParser = createMarkdownIt();

function markdownToPlainText(markdown: string) {
  return replyTextParser.render(markdown)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li(?:\s[^>]*)?>/gi, '• ')
    .replace(/<\/(?:p|h[1-6]|li|blockquote|pre|tr)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function conversationTitle(messages: ChatTurn[]) {
  const firstPrompt = messages.find((turn) => turn.role === 'user')?.content.trim();
  if (!firstPrompt) return 'New conversation';
  return firstPrompt.length > 34 ? `${firstPrompt.slice(0, 34).trimEnd()}…` : firstPrompt;
}

type IconName =
  | 'line.3.horizontal'
  | 'square.and.pencil'
  | 'clock.arrow.circlepath'
  | 'books.vertical'
  | 'gearshape'
  | 'xmark'
  | 'photo'
  | 'pencil'
  | 'globe'
  | 'arrow.up'
  | 'plus'
  | 'mic'
  | 'folder'
  | 'chevron.right'
  | 'bubble.left'
  | 'eyeglasses'
  | 'checkmark.circle'
  | 'doc.on.doc'
  | 'doc.text'
  | 'camera'
  | 'puzzlepiece.extension'
  | 'sparkles'
  | 'chevron.left'
  | 'square.and.arrow.up'
  | 'arrow.triangle.branch'
  | 'waveform'
  | 'stop.fill'
  | 'mic.slash';

const androidSymbolNames = {
  'line.3.horizontal': 'menu',
  'square.and.pencil': 'edit',
  'clock.arrow.circlepath': 'history',
  'books.vertical': 'library_books',
  gearshape: 'settings',
  xmark: 'close',
  photo: 'image',
  pencil: 'edit',
  globe: 'public',
  'arrow.up': 'arrow_upward',
  plus: 'add',
  mic: 'mic',
  folder: 'folder',
  'chevron.right': 'chevron_right',
  'bubble.left': 'chat_bubble_outline',
  eyeglasses: 'eyeglasses',
  'checkmark.circle': 'check_circle',
  'doc.on.doc': 'content_copy',
  'doc.text': 'description',
  camera: 'photo_camera',
  'puzzlepiece.extension': 'extension',
  sparkles: 'auto_awesome',
  'chevron.left': 'chevron_left',
  'square.and.arrow.up': 'ios_share',
  'arrow.triangle.branch': 'call_split',
  waveform: 'graphic_eq',
  'stop.fill': 'stop',
  'mic.slash': 'mic_off',
} satisfies Record<IconName, AndroidSymbol>;

export default function HomeScreen() {
  const dark = useStableColorScheme() === 'dark';
  const { accentTokens } = useAppearancePreferences();
  const networkState = useNetworkState();
  const [networkProbeFailed, setNetworkProbeFailed] = useState(false);
  const isOnline = networkState.isConnected !== false
    && networkState.isInternetReachable !== false
    && !networkProbeFailed;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [incognitoMode, setIncognitoMode] = useState(false);
  const [normalMessages, setNormalMessages] = useState<ChatTurn[]>([]);
  const [incognitoMessages, setIncognitoMessages] = useState<ChatTurn[]>([]);
  const chatHistory = useChatHistory();
  const { saveConversation } = chatHistory;
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [showAllChats, setShowAllChats] = useState(false);
  const projectStore = useChatProjects();
  const { saveProject } = projectStore;
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [showProjects, setShowProjects] = useState(false);
  const [projectDraft, setProjectDraft] = useState<ProjectDraft | null>(null);
  const [projectEditorKey, setProjectEditorKey] = useState(0);
  const activeProject = !incognitoMode && activeProjectId
    ? projectStore.projects.find((project) => project.id === activeProjectId) ?? null
    : null;
  const [temporaryConversations, setTemporaryConversations] = useState<SavedConversation[]>([]);
  const [copiedReplyKey, setCopiedReplyKey] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [attachmentMenuPage, setAttachmentMenuPage] = useState<'main' | 'plugins'>('main');
  const [attachmentMenuPosition, setAttachmentMenuPosition] = useState<{ left: number; bottom: number } | null>(null);
  const [isPreparingAttachment, setIsPreparingAttachment] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const voiceInput = useVoiceRecorder();
  const { stop: stopVoiceInput } = voiceInput;
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const composerAnchorRef = useRef<ComponentRef<typeof View>>(null);
  const messageListRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const requestGeneration = useRef(0);
  const conversationIdCounter = useRef(0);
  const mascotFloat = useMemo(() => new Animated.Value(0), []);
  const mascotGlow = useMemo(() => new Animated.Value(0), []);
  const mascotFrame = useMemo(() => new Animated.Value(0), []);
  const drawerProgress = useMemo(() => new Animated.Value(0), []);
  const activeMessages = incognitoMode ? incognitoMessages : normalMessages;
  // Inside a project the menu lists that project's chats; otherwise every saved chat.
  const visibleConversations: SavedConversation[] = incognitoMode
    ? temporaryConversations
    : activeProjectId
      ? chatHistory.conversations.filter((conversation) => conversation.projectId === activeProjectId)
      : chatHistory.conversations;
  const hasConversation = activeMessages.length > 0;

  const measureAttachmentMenu = useCallback(() => {
    if (!attachmentMenuOpen) return;
    requestAnimationFrame(() => {
      composerAnchorRef.current?.measureInWindow((x, y) => {
        const left = Math.round(Math.max(12, x));
        const bottom = Math.round(Math.max(12, height - y + 12));
        setAttachmentMenuPosition((current) =>
          current?.left === left && current.bottom === bottom ? current : { left, bottom },
        );
      });
    });
  }, [attachmentMenuOpen, height]);

  const colors = useMemo(
    () => ({
      background: dark ? '#000000' : '#F7F8FC',
      surface: dark ? '#101116' : '#FFFFFF',
      surfaceElevated: dark ? '#191B23' : '#FFFFFF',
      composer: dark ? '#191B23' : '#FFFFFF',
      primaryText: dark ? '#F2F3F8' : '#171923',
      secondaryText: dark ? '#A0A5B5' : '#73798A',
      tertiaryText: dark ? '#73798B' : '#969BA9',
      accent: accentTokens.accent,
      accentSoft: accentTokens.soft,
      accentText: accentTokens.text,
      icon: dark ? '#C8CBDA' : '#555D70',
      border: dark ? '#292C36' : '#E7E9F0',
      scrim: 'rgba(0,0,0,0.58)',
      sendDisabled: dark ? '#303342' : '#E6E9F2',
      sendDisabledIcon: dark ? '#898FA5' : '#A2A8B8',
      shadow: dark ? '#000000' : '#18213A',
    }),
    [dark, accentTokens],
  );

  useEffect(() => {
    if (drawerOpen) {
      Animated.timing(drawerProgress, {
        toValue: 1,
        duration: 240,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start();
    } else {
      drawerProgress.setValue(0);
    }
  }, [drawerOpen, drawerProgress]);

  useEffect(() => {
    if (attachmentMenuOpen) measureAttachmentMenu();
  }, [attachmentMenuOpen, height, width, pendingAttachments.length, measureAttachmentMenu]);

  useEffect(() => {
    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
    if (networkState.isConnected === false) {
      return;
    }
    if (!supabaseUrl) return;

    // iOS reports internet reachability as the same value as connectivity, so
    // probe Jarvis's own Supabase host to catch Wi-Fi links without internet.
    let active = true;
    let controller: AbortController | null = null;
    const checkNetwork = async () => {
      if (controller) return;
      const nextController = new AbortController();
      controller = nextController;
      const timeout = setTimeout(() => nextController.abort(), 3500);
      try {
        await fetch(`${supabaseUrl}/rest/v1/`, {
          method: 'HEAD',
          cache: 'no-store',
          signal: nextController.signal,
          ...(Platform.OS === 'web' ? { mode: 'no-cors' as const } : {}),
        });
        if (active) setNetworkProbeFailed(false);
      } catch {
        if (active) setNetworkProbeFailed(true);
      } finally {
        clearTimeout(timeout);
        if (controller === nextController) controller = null;
      }
    };

    void checkNetwork();
    const interval = setInterval(() => void checkNetwork(), 20_000);
    return () => {
      active = false;
      clearInterval(interval);
      controller?.abort();
    };
  }, [networkState.isConnected]);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(enabled);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    mascotFloat.stopAnimation();
    mascotGlow.stopAnimation();
    mascotFrame.stopAnimation();
    mascotFloat.setValue(0);
    mascotGlow.setValue(0);
    mascotFrame.setValue(isOnline ? 0 : 3);
    if (reduceMotion || !isOnline) {
      return;
    }

    const floating = Animated.loop(
      Animated.sequence([
        Animated.timing(mascotFloat, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(mascotFloat, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    );
    const glowing = Animated.loop(
      Animated.sequence([
        Animated.timing(mascotGlow, { toValue: 1, duration: 1900, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(mascotGlow, { toValue: 0, duration: 1900, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    );
    const changePose = (toValue: number) =>
      Animated.timing(mascotFrame, { toValue, duration: 1, useNativeDriver: USE_NATIVE_DRIVER });
    const posing = Animated.loop(
      Animated.sequence([
        Animated.delay(320),
        changePose(1),
        Animated.delay(420),
        changePose(0),
        Animated.delay(420),
        changePose(1),
        Animated.delay(420),
        changePose(2),
        Animated.delay(850),
        changePose(1),
        Animated.delay(420),
        changePose(0),
        Animated.delay(780),
      ]),
    );
    floating.start();
    glowing.start();
    posing.start();
    return () => {
      floating.stop();
      glowing.stop();
      posing.stop();
    };
  }, [isOnline, mascotFloat, mascotFrame, mascotGlow, reduceMotion]);

  useEffect(() => {
    if (hasConversation || isSending) {
      messageListRef.current?.scrollToEnd({ animated: true });
    }
  }, [activeMessages.length, hasConversation, isSending]);

  // Normal chats are saved to history as they happen; only incognito chats are
  // kept in this short, in-memory list that ends when incognito is turned off.
  const archiveConversation = (messages: ChatTurn[], temporary: boolean) => {
    if (messages.length === 0 || !temporary) return;

    const conversation: SavedConversation = {
      id: `temporary-${++conversationIdCounter.current}`,
      title: conversationTitle(messages),
      messages: [...messages],
    };
    setTemporaryConversations((current) => [conversation, ...current].slice(0, 8));
  };

  const startNewChat = () => {
    requestGeneration.current += 1;
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    setIsSending(false);
    archiveConversation(activeMessages, incognitoMode);
    if (incognitoMode) setIncognitoMessages([]);
    else {
      setNormalMessages([]);
      setActiveConversationId(null);
    }
    setDrawerOpen(false);
    Keyboard.dismiss();
  };

  const toggleIncognito = () => {
    requestGeneration.current += 1;
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    setIsSending(false);
    if (incognitoMode) {
      setIncognitoMessages([]);
      setTemporaryConversations([]);
      setIncognitoMode(false);
    } else {
      setIncognitoMessages([]);
      setTemporaryConversations([]);
      setIncognitoMode(true);
    }
    Keyboard.dismiss();
  };

  const openConversation = (conversation: SavedConversation) => {
    requestGeneration.current += 1;
    archiveConversation(activeMessages, incognitoMode);
    if (incognitoMode) {
      setIncognitoMessages([...conversation.messages]);
      setTemporaryConversations((current) => current.filter((item) => item.id !== conversation.id));
    } else {
      setNormalMessages([...conversation.messages]);
      setActiveConversationId(conversation.id);
      setActiveProjectId(conversation.projectId ?? null);
    }
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    setIsSending(false);
    setDrawerOpen(false);
    Keyboard.dismiss();
  };

  const branchFromReply = (messageIndex: number) => {
    const branchMessages = activeMessages.slice(0, messageIndex + 1);
    if (activeMessages[messageIndex]?.role !== 'assistant' || branchMessages.length === 0) return;

    requestGeneration.current += 1;
    archiveConversation(activeMessages, incognitoMode);
    if (incognitoMode) setIncognitoMessages(branchMessages);
    else {
      // A branch becomes its own saved chat; the original stays as it was.
      const branchId = createConversationId();
      setNormalMessages(branchMessages);
      setActiveConversationId(branchId);
      saveConversation(branchId, `${conversationTitle(branchMessages)} (branch)`, branchMessages, activeProjectId);
    }
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    setIsSending(false);
    inputRef.current?.focus();
  };

  const copyReply = async (replyKey: string, content: string) => {
    try {
      const copied = await Clipboard.setStringAsync(markdownToPlainText(content));
      if (!copied) {
        Alert.alert('Copy unavailable', 'Your browser could not copy this reply.');
        return;
      }
      setCopiedReplyKey(replyKey);
      setTimeout(() => setCopiedReplyKey((current) => current === replyKey ? null : current), 1800);
    } catch {
      Alert.alert('Copy unavailable', 'Jarvis could not copy this reply.');
    }
  };

  const shareReply = async (content: string) => {
    const plainText = markdownToPlainText(content);
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({ title: 'Jarvis response', text: plainText });
          return;
        }
        const copied = await Clipboard.setStringAsync(plainText);
        Alert.alert(
          copied ? 'Reply copied' : 'Sharing unavailable',
          copied ? 'This browser does not offer a share sheet, so the reply was copied.' : 'Your browser could not share or copy this reply.',
        );
        return;
      }
      await Share.share({ message: plainText, title: 'Jarvis response' }, { dialogTitle: 'Share Jarvis response' });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      Alert.alert('Share unavailable', 'Jarvis could not open the share menu.');
    }
  };

  const searchWebForReply = async (content: string) => {
    const query = markdownToPlainText(content).slice(0, 180).trim();
    if (!query) return;
    try {
      await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
    } catch {
      Alert.alert('Search unavailable', 'Jarvis could not open web search.');
    }
  };

  const chooseNavigation = (item: NavigationItem) => {
    if (item === 'New Chat') {
      startNewChat();
      return;
    }
    if (item === 'Chat History') {
      setShowProjects(false);
      setShowAllChats((current) => !current);
      return;
    }
    if (item === 'Projects') {
      setShowAllChats(false);
      setShowProjects((current) => !current);
      void projectStore.refresh();
      return;
    }
    setDrawerOpen(false);
    if (item === 'Settings') {
      router.push('/settings');
      return;
    }
    Alert.alert(item, 'This section is not available yet.');
  };

  // Opening a project (or leaving one with null) starts a fresh chat in it.
  const enterProject = (projectId: string | null) => {
    requestGeneration.current += 1;
    if (incognitoMode) {
      setIncognitoMode(false);
      setIncognitoMessages([]);
      setTemporaryConversations([]);
    }
    setActiveProjectId(projectId);
    setNormalMessages([]);
    setActiveConversationId(null);
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
    setIsSending(false);
    setShowProjects(false);
    setDrawerOpen(false);
    Keyboard.dismiss();
  };

  const openProjectEditor = (project?: { id: string; name: string; instructions: string }) => {
    setProjectEditorKey((current) => current + 1);
    setProjectDraft(project ? { id: project.id, name: project.name, instructions: project.instructions } : { id: null, name: '', instructions: '' });
  };

  const saveProjectDraft = (name: string, instructions: string) => {
    const isNew = !projectDraft?.id;
    const projectId = projectDraft?.id ?? createConversationId();
    saveProject(projectId, name, instructions);
    setProjectDraft(null);
    if (isNew) enterProject(projectId);
  };

  const chooseQuickAction = (prompt: string) => {
    setMessage(prompt);
    inputRef.current?.focus();
  };

  const prepareImageAttachment = async (asset: ImagePicker.ImagePickerAsset): Promise<ChatAttachment> => {
    const maxEdge = 1024;
    const longestEdge = Math.max(asset.width, asset.height);
    const scale = longestEdge > 0 ? Math.min(1, maxEdge / longestEdge) : 1;
    const imageContext = ImageManipulatorAPI.manipulate(asset.uri, {
      maxWidth: maxEdge,
      maxHeight: maxEdge,
    });
    if (scale < 1 && asset.width > 0 && asset.height > 0) {
      imageContext.resize({
        width: Math.max(1, Math.round(asset.width * scale)),
        height: Math.max(1, Math.round(asset.height * scale)),
      });
    }
    const renderedImage = await imageContext.renderAsync();
    try {
      const compressed = await renderedImage.saveAsync({
        compress: 0.68,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!compressed.base64) throw new Error('Jarvis could not prepare that image.');
      if (compressed.base64.length > 1_500_000) {
        throw new Error('That image is still too large after compression. Choose a smaller photo.');
      }

      return {
        kind: 'image',
        name: asset.fileName || `photo-${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
        uri: compressed.uri,
        base64: compressed.base64,
      };
    } finally {
      renderedImage.release();
      imageContext.release();
    }
  };

  const addPickedImages = async (assets: ImagePicker.ImagePickerAsset[]) => {
    const availableSlots = Math.max(0, 3 - pendingAttachments.length);
    if (availableSlots === 0) {
      setChatError('You can attach up to 3 items to one message.');
      return;
    }
    if (assets.length > availableSlots) {
      setChatError(`Only the first ${availableSlots} selected photo${availableSlots === 1 ? '' : 's'} will be attached.`);
    } else {
      setChatError(null);
    }

    setIsPreparingAttachment(true);
    try {
      const prepared: ChatAttachment[] = [];
      for (const asset of assets.slice(0, availableSlots)) {
        prepared.push(await prepareImageAttachment(asset));
      }
      setPendingAttachments((current) => [...current, ...prepared].slice(0, 3));
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Jarvis could not attach that image.');
    } finally {
      setIsPreparingAttachment(false);
    }
  };

  const chooseCamera = async () => {
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setChatError('Allow camera access in your device settings to take a photo for Jarvis.');
          return;
        }
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] });
      if (!result.canceled) await addPickedImages(result.assets);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Jarvis could not open the camera.');
    }
  };

  const choosePhotos = async () => {
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 3,
      });
      if (!result.canceled) await addPickedImages(result.assets);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Jarvis could not open your photos.');
    }
  };

  const chooseFiles = async () => {
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/*', 'application/json'],
        multiple: true,
        copyToCacheDirectory: true,
        base64: false,
      });
      if (result.canceled) return;

      const supportedExtensions = /\.(txt|md|markdown|csv|json|xml|yaml|yml|log|html|css|js|jsx|ts|tsx|py|sql)$/i;
      const availableSlots = Math.max(0, 3 - pendingAttachments.length);
      const attachments: ChatAttachment[] = [];
      for (const asset of result.assets.slice(0, availableSlots)) {
        if (!supportedExtensions.test(asset.name)) {
          setChatError('Files can attach text, Markdown, CSV, JSON, XML, YAML, code, and log files.');
          continue;
        }
        if (asset.size && asset.size > 200_000) {
          setChatError(`${asset.name} is too large. Choose a text file under 200 KB.`);
          continue;
        }
        const text = (await readPickedTextFile(asset)).trim();
        if (!text) {
          setChatError(`${asset.name} is empty.`);
          continue;
        }
        if (text.length > 20_000) {
          setChatError(`${asset.name} is too long. Text files must be 20,000 characters or less.`);
          continue;
        }
        attachments.push({
          kind: 'text',
          name: asset.name,
          mimeType: asset.mimeType || 'text/plain',
          text,
        });
      }
      if (attachments.length > 0) {
        setPendingAttachments((current) => [...current, ...attachments].slice(0, 3));
        setChatError(null);
      } else if (availableSlots === 0) {
        setChatError('You can attach up to 3 items to one message.');
      }
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Jarvis could not read that file.');
    }
  };

  const openWebSearch = async () => {
    const query = message.trim().replace(/^search the web for:\s*/i, '');
    if (!query) {
      setAttachmentMenuOpen(false);
      setAttachmentMenuPage('main');
      setMessage('');
      setChatError('Type what you want to search, then choose + → Plugins → Search the web.');
      return;
    }
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    try {
      await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
    } catch {
      setChatError('Jarvis could not open web search.');
    }
  };

  const removePendingAttachment = (index: number) => {
    setPendingAttachments((current) => current.filter((_, attachmentIndex) => attachmentIndex !== index));
  };

  // `spokenText` comes from voice mode: it sends that text instead of the
  // composer's draft and attachments, and leaves the draft untouched.
  const sendMessage = async (spokenText?: string): Promise<VoiceTurnResult> => {
    const fromVoice = spokenText !== undefined;
    const content = (fromVoice ? spokenText : message).trim();
    const attachments = fromVoice ? [] : pendingAttachments;
    if (!isOnline) return { ok: false, error: 'You are offline. Reconnect to talk to Jarvis.' };
    if ((!content && attachments.length === 0) || isSending) {
      return { ok: false, error: 'Jarvis is still answering. Try again in a moment.' };
    }

    const mode = incognitoMode;
    const currentMessages = mode ? incognitoMessages : normalMessages;
    const nextMessages: ChatTurn[] = [
      ...currentMessages,
      { role: 'user', content, ...(attachments.length > 0 ? { attachments } : {}) },
    ];
    const messagesForRequest = nextMessages.slice(-14).map((turn, index, turns) =>
      index === turns.length - 1 || !turn.attachments ? turn : { role: turn.role, content: turn.content },
    );
    const requestId = ++requestGeneration.current;
    // Normal chats are saved when sent and again when the reply arrives, so
    // nothing is lost if the reply fails or the app closes in between.
    const conversationId = mode ? null : (activeConversationId ?? createConversationId());
    if (conversationId) {
      if (!activeConversationId) setActiveConversationId(conversationId);
      saveConversation(conversationId, conversationTitle(nextMessages), nextMessages, activeProjectId);
    }
    if (!fromVoice) {
      setMessage('');
      setPendingAttachments([]);
    }
    setAttachmentMenuOpen(false);
    setAttachmentMenuPage('main');
    setChatError(null);
    setIsSending(true);
    Keyboard.dismiss();
    if (mode) setIncognitoMessages(nextMessages);
    else setNormalMessages(nextMessages);

    try {
      const reply = await requestJarvisReply(messagesForRequest, {
        instructions: mode ? undefined : activeProject?.instructions,
      });
      const withReply: ChatTurn[] = [...nextMessages, { role: 'assistant', content: reply }];
      // Keep the reply in history even if you switched chats while it was loading.
      if (conversationId) saveConversation(conversationId, conversationTitle(withReply), withReply);
      if (requestGeneration.current !== requestId) return { ok: false, error: 'This conversation changed.' };
      if (mode) setIncognitoMessages(withReply);
      else setNormalMessages(withReply);
      return { ok: true, reply };
    } catch (error) {
      const failure = error instanceof Error ? error.message : 'Jarvis could not send a reply. Try again.';
      if (requestGeneration.current === requestId) setChatError(failure);
      return { ok: false, error: failure };
    } finally {
      if (requestGeneration.current === requestId) setIsSending(false);
    }
  };

  const finishVoiceInput = useCallback(async () => {
    setIsTranscribing(true);
    try {
      const uri = await stopVoiceInput();
      if (!uri) return;
      const text = await transcribeRecording(uri);
      if (!text) {
        setChatError("Jarvis didn't catch any words. Try again.");
        return;
      }
      setMessage((current) => (current.trim() ? `${current.trimEnd()} ${text}` : text));
      inputRef.current?.focus();
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Jarvis could not transcribe that recording.');
    } finally {
      setIsTranscribing(false);
    }
  }, [stopVoiceInput]);

  const showMicrophoneSettingsAlert = (error: unknown) => {
    if (error instanceof MicrophonePermissionError) {
      Alert.alert('Microphone access needed', error.message, [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings() },
      ]);
    } else {
      setChatError(error instanceof Error ? error.message : 'Jarvis could not start listening.');
    }
  };

  const toggleVoiceInput = async () => {
    if (isTranscribing) return;
    if (voiceInput.isRecording) {
      await finishVoiceInput();
      return;
    }
    if (!isOnline) return;
    setChatError(null);
    setAttachmentMenuOpen(false);
    Keyboard.dismiss();
    try {
      await voiceInput.start();
    } catch (error) {
      showMicrophoneSettingsAlert(error);
    }
  };

  // Dictation stops on its own at the length limit.
  useEffect(() => {
    if (!voiceInput.isRecording) return;
    const timer = setTimeout(() => void finishVoiceInput(), MAX_VOICE_RECORDING_MS);
    return () => clearTimeout(timer);
  }, [voiceInput.isRecording, finishVoiceInput]);

  const openVoiceMode = () => {
    if (!isOnline || voiceInput.isRecording || isTranscribing) return;
    Keyboard.dismiss();
    setAttachmentMenuOpen(false);
    setChatError(null);
    setVoiceModeOpen(true);
  };

  const voiceModeIcon = (name: 'close' | 'mic' | 'micOff', color: string, size: number) =>
    name === 'close'
      ? icon('xmark', '×', color, size)
      : name === 'micOff'
        ? icon('mic.slash', '⌀', color, size)
        : icon('mic', '⌁', color, size);

  const drawerWidth = Math.min(328, Math.max(280, width - 48));
  const mascotFrameTranslateX = mascotFrame.interpolate({
    inputRange: [0, 1, 2, 3],
    outputRange: [0, -MASCOT_FRAME_SIZE, 0, -MASCOT_FRAME_SIZE],
    extrapolate: 'clamp',
  });
  const mascotFrameTranslateY = mascotFrame.interpolate({
    inputRange: [0, 1, 2, 3],
    outputRange: [0, 0, -MASCOT_FRAME_SIZE, -MASCOT_FRAME_SIZE],
    extrapolate: 'clamp',
  });

  const icon = (name: IconName, fallback: string, color = colors.icon, size = 21) => {
    const platformName: { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol } = {
      ios: name,
      android: androidSymbolNames[name],
      web: androidSymbolNames[name],
    };
    return (
      <SymbolView
        name={platformName}
        fallback={<Text style={{ color, fontSize: size, lineHeight: size + 2 }}>{fallback}</Text>}
        tintColor={color}
        size={size}
      />
    );
  };

  const navRow = (item: NavigationItem, symbol: IconName, fallback: string, active = false) => (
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

  const toolMenuRow = (
    title: string,
    symbol: IconName,
    fallback: string,
    onPress: () => void,
    options: { disabled?: boolean; chevron?: boolean; selected?: boolean; detail?: string } = {},
  ) => (
    <Pressable
      key={title}
      accessibilityRole="button"
      accessibilityLabel={options.detail ? `${title}, ${options.detail}` : title}
      accessibilityState={{ disabled: options.disabled, selected: options.selected }}
      disabled={options.disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.toolMenuItem, pressed && !options.disabled && styles.pressed, options.disabled && styles.disabledToolMenuItem]}>
      <View style={[styles.toolMenuIcon, { backgroundColor: colors.accentSoft }]}>
        {icon(symbol, fallback, options.disabled ? colors.tertiaryText : colors.accentText, 19)}
      </View>
      <View style={styles.toolMenuCopy}>
        <Text style={[styles.toolMenuTitle, { color: options.disabled ? colors.secondaryText : colors.primaryText }]}>{title}</Text>
        {options.detail ? <Text style={[styles.toolMenuDetail, { color: colors.tertiaryText }]}>{options.detail}</Text> : null}
      </View>
      {options.selected ? icon('checkmark.circle', '✓', colors.accent, 19) : null}
      {options.chevron ? icon('chevron.right', '›', colors.tertiaryText, 17) : null}
    </Pressable>
  );

  // Floating panels over the conversation (plus menu, drawer) share one denser
  // material so text behind them never competes with their contents.
  const overlayGlassTint = dark ? 'rgba(16,17,22,0.82)' : 'rgba(242,244,250,0.82)';

  const attachmentMenu = attachmentMenuOpen ? (
    <View
      accessibilityViewIsModal
      style={[
        styles.attachmentMenu,
        {
          left: attachmentMenuPosition?.left ?? 16,
          bottom: attachmentMenuPosition?.bottom ?? 12,
          shadowColor: colors.shadow,
        },
      ]}>
      <GlassSurface
        dark={dark}
        accent={colors.accent}
        fallbackColor={colors.composer}
        tintColor={overlayGlassTint}
        style={[StyleSheet.absoluteFill, styles.attachmentMenuGlass]}>
        <View />
      </GlassSurface>
      <View style={styles.attachmentMenuContents}>
      {attachmentMenuPage === 'main' ? (
        <>
          {toolMenuRow('Camera', 'camera', '◉', () => void chooseCamera())}
          {toolMenuRow('Photos', 'photo', '▧', () => void choosePhotos())}
          {toolMenuRow('Files', 'doc.text', '▤', () => void chooseFiles())}
          {toolMenuRow('Plugins', 'puzzlepiece.extension', '⊞', () => setAttachmentMenuPage('plugins'), { chevron: true })}
          {toolMenuRow('Think harder', 'sparkles', '✦', () => undefined, { disabled: true, detail: 'Unavailable right now' })}
        </>
      ) : (
        <>
          <View style={styles.attachmentMenuHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to attachments and tools"
              hitSlop={8}
              onPress={() => setAttachmentMenuPage('main')}
              style={({ pressed }) => [styles.toolMenuBackButton, pressed && styles.pressed]}>
              {icon('chevron.left', '‹', colors.secondaryText, 18)}
            </Pressable>
            <Text style={[styles.attachmentMenuHeading, { color: colors.primaryText }]}>Plugins</Text>
          </View>
          {toolMenuRow('Search the web', 'globe', '◎', () => void openWebSearch(), { detail: 'Open your search in Google' })}
          <Text style={[styles.pluginMenuNote, { color: colors.tertiaryText }]}>Browser search is available. No AI plugins are connected.</Text>
        </>
      )}
      </View>
    </View>
  ) : null;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}>
        <View style={[styles.headerSafeArea, { paddingTop: insets.top }]}>
          <View style={styles.header}>
            <GlassSurface
              dark={dark}
              accent={colors.accent}
              fallbackColor={colors.surface}
              tintColor={dark ? 'rgba(15,17,23,0.44)' : 'rgba(240,243,249,0.42)'}
              style={styles.headerButtonSurface}
              interactive>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open navigation"
                hitSlop={8}
                onPress={() => {
                  Keyboard.dismiss();
                  setAttachmentMenuOpen(false);
                  setAttachmentMenuPage('main');
                  setAttachmentMenuPosition(null);
                  setShowAllChats(false);
                  setShowProjects(false);
                  setDrawerOpen(true);
                  void chatHistory.refresh();
                  void projectStore.refresh();
                }}
                style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
                {icon('line.3.horizontal', '☰', colors.icon, 20)}
              </Pressable>
            </GlassSurface>
            <GlassSurface
              dark={dark}
              accent={colors.accent}
              fallbackColor={incognitoMode ? colors.accentSoft : colors.surface}
              tintColor={dark ? 'rgba(15,17,23,0.44)' : 'rgba(240,243,249,0.42)'}
              style={styles.headerButtonSurface}
              interactive>
              <Pressable
              accessibilityRole="button"
                accessibilityLabel={incognitoMode ? 'Turn off incognito mode' : 'Turn on incognito mode'}
                accessibilityState={{ selected: incognitoMode }}
              hitSlop={8}
                onPress={toggleIncognito}
                style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
                {icon(incognitoMode ? 'checkmark.circle' : 'eyeglasses', incognitoMode ? '✓' : '◉', incognitoMode ? colors.accentText : colors.icon, 20)}
              </Pressable>
            </GlassSurface>
          </View>
          {activeProject ? (
            <View style={styles.projectBannerRow}>
              <GlassSurface
                dark={dark}
                accent={colors.accent}
                fallbackColor={colors.surface}
                tintColor={dark ? 'rgba(15,17,23,0.44)' : 'rgba(240,243,249,0.42)'}
                style={styles.projectBanner}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Project ${activeProject.name}. Edit project`}
                  onPress={() => openProjectEditor(activeProject)}
                  style={({ pressed }) => [styles.projectBannerMain, pressed && styles.pressed]}>
                  {icon('folder', '▱', colors.accentText, 15)}
                  <Text numberOfLines={1} style={[styles.projectBannerName, { color: colors.primaryText }]}>
                    {activeProject.name}
                  </Text>
                  {activeProject.instructions ? (
                    <Text style={[styles.projectBannerMeta, { color: colors.tertiaryText }]}>· Instructions on</Text>
                  ) : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Leave project"
                  hitSlop={8}
                  onPress={() => enterProject(null)}
                  style={({ pressed }) => [styles.projectBannerClose, pressed && styles.pressed]}>
                  {icon('xmark', '×', colors.secondaryText, 13)}
                </Pressable>
              </GlassSurface>
            </View>
          ) : null}
        </View>

        <ScrollView
          ref={messageListRef}
          style={styles.contentScroll}
          contentContainerStyle={[
            styles.contentContainer,
            hasConversation ? styles.chatContentContainer : styles.homeContentContainer,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {hasConversation ? (
            <View style={styles.messageList}>
              {activeMessages.map((turn, index) => {
                const messageKey = `${incognitoMode ? 'incognito' : 'regular'}-${index}`;
                if (turn.role === 'assistant') {
                  const replyKey = `${messageKey}-${turn.content}`;
                  const copied = copiedReplyKey === replyKey;
                  return (
                    <View key={messageKey} style={[styles.messageRow, styles.assistantMessageRow]}>
                      <View style={styles.assistantMessageGroup}>
                        <View
                          style={[
                            styles.assistantReplyBubble,
                            {
                              backgroundColor: colors.surfaceElevated,
                              borderColor: dark ? 'rgba(255,255,255,0.075)' : 'rgba(32,43,76,0.07)',
                            },
                          ]}>
                          <AssistantMarkdown
                            content={turn.content}
                            dark={dark}
                            textColor={colors.primaryText}
                            accent={colors.accent}
                            border={colors.border}
                          />
                        </View>
                        <View style={styles.assistantReplyActions}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={copied ? 'Reply copied' : 'Copy reply'}
                            hitSlop={7}
                            onPress={() => void copyReply(replyKey, turn.content)}
                            style={({ pressed }) => [styles.assistantActionButton, pressed && styles.pressed]}>
                            {icon(copied ? 'checkmark.circle' : 'doc.on.doc', copied ? '✓' : '▢', copied ? colors.accent : colors.tertiaryText, 16)}
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Share reply"
                            hitSlop={7}
                            onPress={() => void shareReply(turn.content)}
                            style={({ pressed }) => [styles.assistantActionButton, pressed && styles.pressed]}>
                            {icon('square.and.arrow.up', '↑', colors.tertiaryText, 16)}
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Branch a new chat from this reply"
                            hitSlop={7}
                            onPress={() => branchFromReply(index)}
                            style={({ pressed }) => [styles.assistantActionButton, pressed && styles.pressed]}>
                            {icon('arrow.triangle.branch', '⑂', colors.tertiaryText, 16)}
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Search the web for this reply"
                            hitSlop={7}
                            onPress={() => void searchWebForReply(turn.content)}
                            style={({ pressed }) => [styles.assistantActionButton, pressed && styles.pressed]}>
                            {icon('globe', '◎', colors.tertiaryText, 16)}
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  );
                }

                return (
                  <View key={messageKey} style={[styles.messageRow, styles.userMessageRow]}>
                    <View
                      style={[
                        styles.messageBubble,
                        styles.userMessageBubble,
                        {
                          backgroundColor: colors.accentSoft,
                          borderColor: dark ? 'rgba(255,255,255,0.07)' : 'rgba(32,43,76,0.07)',
                        },
                      ]}>
                      {turn.attachments?.length ? (
                        <View style={styles.userAttachmentList}>
                          {turn.attachments.map((attachment, attachmentIndex) =>
                            attachment.kind === 'image' ? (
                              <Image
                                key={`${messageKey}-attachment-${attachmentIndex}`}
                                source={{ uri: attachment.uri }}
                                contentFit="cover"
                                style={styles.userImageAttachment}
                                accessibilityLabel={`Attached image ${attachment.name}`}
                              />
                            ) : (
                              <View key={`${messageKey}-attachment-${attachmentIndex}`} style={styles.userFileAttachment}>
                                {icon('doc.text', '▤', colors.accentText, 17)}
                                <Text numberOfLines={1} style={[styles.userFileAttachmentName, { color: colors.accentText }]}>
                                  {attachment.name}
                                </Text>
                              </View>
                            ),
                          )}
                        </View>
                      ) : null}
                      {turn.content ? <Text style={[styles.messageText, { color: colors.accentText }]}>{turn.content}</Text> : null}
                    </View>
                  </View>
                );
              })}
              {isSending ? (
                <View style={styles.thinkingRow}>
                  <ActivityIndicator size="small" color={colors.accent} />
                  <Text style={[styles.thinkingText, { color: colors.secondaryText }]}>Jarvis is thinking</Text>
                </View>
              ) : null}
              {chatError ? <Text accessibilityRole="alert" style={[styles.chatError, { color: dark ? '#FF9C9C' : '#B42318' }]}>{chatError}</Text> : null}
            </View>
          ) : incognitoMode ? (
            <View style={styles.temporaryChatEmpty}>
              <Text style={[styles.temporaryChatTitle, { color: colors.primaryText }]}>Temporary chat</Text>
              <Text style={[styles.temporaryChatDescription, { color: colors.secondaryText }]}>Leaving incognito clears this conversation from Jarvis. Messages are still sent to OpenRouter for replies.</Text>
            </View>
          ) : (
            <>
              <View style={styles.mascotHeroArea}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.mascotHalo,
                    {
                      backgroundColor: isOnline
                        ? (dark ? 'rgba(29,111,255,0.28)' : 'rgba(45,125,255,0.16)')
                        : (dark ? 'rgba(239,63,76,0.24)' : 'rgba(232,65,76,0.15)'),
                    },
                    {
                      opacity: isOnline
                        ? mascotGlow.interpolate({ inputRange: [0, 1], outputRange: [0.12, 0.34] })
                        : 0.3,
                      transform: [{
                        scale: isOnline
                          ? mascotGlow.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.04] })
                          : 1,
                      }],
                    },
                  ]}
                />
                <Animated.View
                  style={[
                    styles.mascotWrap,
                    {
                      transform: [
                        { translateY: mascotFloat.interpolate({ inputRange: [0, 1], outputRange: [4, -8] }) },
                        { rotate: mascotFloat.interpolate({ inputRange: [0, 1], outputRange: ['-1.5deg', '1.5deg'] }) },
                        { scale: mascotFloat.interpolate({ inputRange: [0, 1], outputRange: [0.99, 1.02] }) },
                      ],
                    },
                  ]}>
                  <View
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={isOnline ? 'Jarvis mascot walking and waving' : 'Jarvis mascot sleeping while offline'}
                    style={styles.mascotFrameViewport}>
                    <Animated.View
                      style={[
                        styles.mascotSpriteSheet,
                        { transform: [{ translateX: mascotFrameTranslateX }, { translateY: mascotFrameTranslateY }] },
                      ]}>
                      <Image
                        source={require('@/assets/images/jarvis-mascot-poses.png')}
                        contentFit="fill"
                        style={styles.mascotSpriteImage}
                      />
                    </Animated.View>
                  </View>
                </Animated.View>
              </View>

              <View style={styles.actionsSection}>
                <View style={styles.quickActions}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Create an image" onPress={() => chooseQuickAction('Create an image: ')} style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
                    {icon('photo', '▧', colors.secondaryText, 22)}
                    <Text style={[styles.quickActionText, { color: colors.primaryText }]}>Create an image</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Write or edit" onPress={() => chooseQuickAction('Help me write or edit: ')} style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
                    {icon('pencil', '✎', colors.secondaryText, 22)}
                    <Text style={[styles.quickActionText, { color: colors.primaryText }]}>Write or edit</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Search the web" onPress={() => chooseQuickAction('Search the web for: ')} style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
                    {icon('globe', '◎', colors.secondaryText, 22)}
                    <Text style={[styles.quickActionText, { color: colors.primaryText }]}>Search the web</Text>
                  </Pressable>
                </View>
              </View>
            </>
          )}
        </ScrollView>

        <View
          style={[
            styles.composerArea,
            {
              paddingBottom: Math.max(insets.bottom, 12) + 8,
              backgroundColor: colors.background,
            },
          ]}>
          <View ref={composerAnchorRef} onLayout={measureAttachmentMenu} style={styles.composerAnchor}>
            <GlassSurface
              dark={dark}
              accent={colors.accent}
              fallbackColor={colors.composer}
              style={styles.composer}
              interactive>
              <View style={styles.composerContents}>
                {pendingAttachments.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pendingAttachments}>
                    {pendingAttachments.map((attachment, index) => (
                      <View key={`${attachment.name}-${index}`} style={styles.pendingAttachmentChip}>
                        {attachment.kind === 'image' ? (
                          <Image source={{ uri: attachment.uri }} contentFit="cover" style={styles.pendingImageThumbnail} />
                        ) : (
                          <View style={[styles.pendingFileThumbnail, { backgroundColor: colors.accentSoft }]}>
                            {icon('doc.text', '▤', colors.accentText, 19)}
                          </View>
                        )}
                        {attachment.kind === 'text' ? (
                          <Text numberOfLines={1} style={[styles.pendingAttachmentName, { color: colors.primaryText }]}>{attachment.name}</Text>
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${attachment.name}`}
                          hitSlop={7}
                          onPress={() => removePendingAttachment(index)}
                          style={({ pressed }) => [
                            styles.removeAttachmentButton,
                            { backgroundColor: dark ? '#30333D' : '#E1E4EB' },
                            pressed && styles.pressed,
                          ]}>
                          {icon('xmark', '×', colors.primaryText, 12)}
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                ) : null}
                <View style={styles.composerRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Attachments and tools"
                    accessibilityState={{ expanded: attachmentMenuOpen }}
                    onPress={() => {
                      setAttachmentMenuPage('main');
                      setChatError(null);
                      if (attachmentMenuOpen) {
                        setAttachmentMenuOpen(false);
                        setAttachmentMenuPosition(null);
                      } else {
                        setAttachmentMenuPosition(null);
                        setAttachmentMenuOpen(true);
                      }
                    }}
                    style={({ pressed }) => [styles.composerToolButton, pressed && styles.pressed]}>
                    {isPreparingAttachment ? <ActivityIndicator size="small" color={colors.accent} /> : icon('plus', '+', colors.secondaryText, 22)}
                  </Pressable>
                  <TextInput
                    ref={inputRef}
                    value={message}
                    onChangeText={setMessage}
                    editable={!voiceInput.isRecording && !isTranscribing}
                    placeholder={
                      voiceInput.isRecording
                        ? `Listening… ${formatRecordingDuration(voiceInput.durationMillis)}`
                        : isTranscribing
                          ? 'Transcribing…'
                          : !isOnline
                            ? 'Offline — reconnect to send a message'
                            : incognitoMode
                              ? 'Temporary chat'
                              : 'Ask Jarvis'
                    }
                    placeholderTextColor={colors.tertiaryText}
                    multiline
                    maxLength={4000}
                    returnKeyType="send"
                    blurOnSubmit
                    onSubmitEditing={() => void sendMessage()}
                    accessibilityLabel={incognitoMode ? 'Temporary chat' : 'Ask Jarvis'}
                    style={[styles.messageInput, { color: colors.primaryText }]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={voiceInput.isRecording ? 'Stop dictation' : 'Dictate a message'}
                    accessibilityState={{ disabled: isTranscribing || (!isOnline && !voiceInput.isRecording) }}
                    disabled={isTranscribing || (!isOnline && !voiceInput.isRecording)}
                    onPress={() => void toggleVoiceInput()}
                    style={({ pressed }) => [
                      styles.composerToolButton,
                      voiceInput.isRecording && { backgroundColor: dark ? 'rgba(255,90,95,0.18)' : 'rgba(225,45,57,0.12)' },
                      pressed && styles.pressed,
                    ]}>
                    {isTranscribing
                      ? <ActivityIndicator size="small" color={colors.accent} />
                      : voiceInput.isRecording
                        ? icon('stop.fill', '■', dark ? '#FF6B70' : '#E12D39', 18)
                        : icon('mic', '⌁', colors.secondaryText, 20)}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={message.trim() || pendingAttachments.length > 0 ? 'Send message' : 'Start voice mode'}
                    accessibilityState={{ disabled: isSending || !isOnline || voiceInput.isRecording || isTranscribing }}
                    disabled={isSending || !isOnline || voiceInput.isRecording || isTranscribing}
                    onPress={() => (message.trim() || pendingAttachments.length > 0 ? void sendMessage() : openVoiceMode())}
                    style={({ pressed }) => [
                      styles.sendButton,
                      { backgroundColor: isOnline ? colors.accent : colors.sendDisabled },
                      pressed && styles.pressed,
                      (isSending || !isOnline || voiceInput.isRecording || isTranscribing) && styles.disabledButton,
                    ]}>
                    {message.trim() || pendingAttachments.length > 0
                      ? icon('arrow.up', '↑', isOnline ? '#FFFFFF' : colors.sendDisabledIcon, 20)
                      : icon('waveform', '▮', isOnline ? '#FFFFFF' : colors.sendDisabledIcon, 21)}
                  </Pressable>
                </View>
              </View>
            </GlassSurface>
          </View>
          {chatError && !hasConversation ? <Text accessibilityRole="alert" style={[styles.chatError, { color: dark ? '#FF9C9C' : '#B42318' }]}>{chatError}</Text> : null}
          <Text style={[styles.disclaimer, { color: colors.tertiaryText }]}>
            Jarvis is AI and can make mistakes. Verify responses.
          </Text>
        </View>
      </KeyboardAvoidingView>

      {attachmentMenuOpen ? (
        <View style={[StyleSheet.absoluteFill, styles.attachmentOverlay]} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close attachments menu"
            onPress={() => {
              setAttachmentMenuOpen(false);
              setAttachmentMenuPage('main');
              setAttachmentMenuPosition(null);
            }}
            style={StyleSheet.absoluteFill}
          />
          {attachmentMenuPosition ? attachmentMenu : null}
        </View>
      ) : null}

      {projectDraft ? (
        <ProjectEditorSheet
          key={projectEditorKey}
          draft={projectDraft}
          accent={colors.accent}
          colors={colors}
          onSave={saveProjectDraft}
          onClose={() => setProjectDraft(null)}
        />
      ) : null}

      {voiceModeOpen ? (
        <VoiceModeOverlay
          dark={dark}
          accent={colors.accent}
          colors={colors}
          reduceMotion={reduceMotion}
          temporary={incognitoMode}
          onSubmit={(text) => sendMessage(text)}
          toSpeech={markdownToPlainText}
          onClose={() => setVoiceModeOpen(false)}
          renderIcon={voiceModeIcon}
        />
      ) : null}

      {drawerOpen ? (
        <View style={[StyleSheet.absoluteFill, styles.drawerOverlay]} pointerEvents="box-none">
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
                backgroundColor: 'transparent',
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
            <GlassSurface
              dark={dark}
              accent={colors.accent}
              fallbackColor={colors.surface}
              tintColor={overlayGlassTint}
              style={[StyleSheet.absoluteFill, styles.drawerGlass]}>
              <View />
            </GlassSurface>
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrand}>
                <Text style={[styles.drawerWordmark, { color: colors.primaryText }]}>Jarvis</Text>
              </View>
            </View>

            <Text style={[styles.drawerSectionLabel, { color: colors.tertiaryText }]}>WORKSPACE</Text>
            <View style={styles.primaryNavigation}>
              {navRow('New Chat', 'plus', '+', true)}
              {navRow('Chat History', 'clock.arrow.circlepath', '◴', showAllChats)}
              {navRow('Projects', 'folder', '▱', showProjects)}
              {navRow('Library', 'books.vertical', '▤')}
            </View>

            {showProjects ? (
              <View style={[styles.recentChats, { borderTopColor: colors.border }]}>
                <View style={styles.recentHeader}>
                  <Text style={[styles.drawerSectionLabel, { color: colors.tertiaryText }]}>
                    {`PROJECTS · ${projectStore.projects.length}`}
                  </Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="New project" hitSlop={8} onPress={() => openProjectEditor()}>
                    <Text style={[styles.drawerSectionLabel, { color: colors.accentText }]}>+ NEW</Text>
                  </Pressable>
                </View>
                {projectStore.projects.length === 0 ? (
                  <View style={styles.emptyHistory}>
                    <View style={[styles.emptyIcon, { backgroundColor: colors.background }]}>
                      {icon('folder', '▱', colors.tertiaryText, 18)}
                    </View>
                    <Text style={[styles.emptyTitle, { color: colors.primaryText }]}>No projects yet</Text>
                    <Text style={[styles.emptyDescription, { color: colors.secondaryText }]}>
                      Group related chats and give Jarvis instructions for them.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openProjectEditor()}
                      style={({ pressed }) => [styles.newProjectButton, { backgroundColor: colors.accent }, pressed && styles.pressed]}>
                      <Text style={styles.newProjectButtonText}>Create project</Text>
                    </Pressable>
                  </View>
                ) : (
                  <ScrollView style={styles.conversationScroll} contentContainerStyle={styles.recentConversationList}>
                    {projectStore.projects.map((project) => {
                      const isActive = project.id === activeProjectId;
                      const chatCount = chatHistory.conversations.filter((conversation) => conversation.projectId === project.id).length;
                      return (
                        <View key={project.id} style={[styles.projectRow, isActive && { backgroundColor: colors.accentSoft }]}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Open project ${project.name}`}
                            accessibilityState={{ selected: isActive }}
                            onPress={() => enterProject(project.id)}
                            style={({ pressed }) => [styles.projectRowMain, pressed && styles.pressed]}>
                            <View style={styles.navigationIcon}>
                              {icon('folder', '▱', isActive ? colors.accentText : colors.secondaryText, 17)}
                            </View>
                            <View style={styles.projectRowCopy}>
                              <Text numberOfLines={1} style={[styles.recentConversationTitle, { color: isActive ? colors.accentText : colors.primaryText }]}>
                                {project.name}
                              </Text>
                              <Text style={[styles.projectRowMeta, { color: colors.tertiaryText }]}>
                                {chatCount === 1 ? '1 chat' : `${chatCount} chats`}
                              </Text>
                            </View>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Edit project ${project.name}`}
                            hitSlop={8}
                            onPress={() => openProjectEditor(project)}
                            style={({ pressed }) => [styles.projectEditButton, pressed && styles.pressed]}>
                            {icon('pencil', '✎', colors.tertiaryText, 15)}
                          </Pressable>
                        </View>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            ) : (
            <View style={[styles.recentChats, { borderTopColor: colors.border }]}>
              <View style={styles.recentHeader}>
                <Text style={[styles.drawerSectionLabel, { color: colors.tertiaryText }]}>
                  {showAllChats
                    ? `${activeProject ? 'PROJECT CHATS' : 'ALL CHATS'} · ${visibleConversations.length}`
                    : activeProject ? 'IN THIS PROJECT' : 'RECENT'}
                </Text>
                {!showAllChats && visibleConversations.length > 5 ? (
                  <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setShowAllChats(true)}>
                    <Text style={[styles.drawerSectionLabel, { color: colors.accentText }]}>SEE ALL</Text>
                  </Pressable>
                ) : null}
              </View>
                {visibleConversations.length === 0 ? (
                  <View style={styles.emptyHistory}>
                    <View style={[styles.emptyIcon, { backgroundColor: colors.background }]}>
                      {icon('bubble.left', '◌', colors.tertiaryText, 18)}
                    </View>
                    <Text style={[styles.emptyTitle, { color: colors.primaryText }]}>No conversations yet</Text>
                    <Text style={[styles.emptyDescription, { color: colors.secondaryText }]}>
                      Your recent chats will appear here.
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    style={styles.conversationScroll}
                    contentContainerStyle={styles.recentConversationList}
                    showsVerticalScrollIndicator={showAllChats}>
                    {(showAllChats ? visibleConversations : visibleConversations.slice(0, 5)).map((conversation) => {
                      const isActive = !incognitoMode && conversation.id === activeConversationId;
                      return (
                        <Pressable
                          key={conversation.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Open conversation ${conversation.title}`}
                          accessibilityState={{ selected: isActive }}
                          onPress={() => openConversation(conversation)}
                          style={({ pressed }) => [
                            styles.recentConversationItem,
                            isActive && { backgroundColor: colors.accentSoft },
                            pressed && styles.pressed,
                          ]}>
                          <View style={styles.navigationIcon}>
                            {icon('bubble.left', '◌', isActive ? colors.accentText : colors.secondaryText, 17)}
                          </View>
                          <Text
                            numberOfLines={1}
                            style={[styles.recentConversationTitle, { color: isActive ? colors.accentText : colors.primaryText }]}>
                            {conversation.title}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
            </View>
            )}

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
  headerButtonSurface: { width: 44, height: 44, borderRadius: 22, elevation: 1 },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentScroll: { flex: 1 },
  contentContainer: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: 24,
    paddingTop: 0,
    paddingBottom: 20,
  },
  homeContentContainer: { justifyContent: 'flex-end', paddingBottom: 8 },
  chatContentContainer: { justifyContent: 'flex-start', paddingHorizontal: 18, paddingTop: 14 },
  temporaryChatEmpty: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 9,
  },
  temporaryChatTitle: { fontSize: 23, lineHeight: 30, fontWeight: '600', textAlign: 'center' },
  temporaryChatDescription: { maxWidth: 390, fontSize: 15, lineHeight: 23, textAlign: 'center' },
  mascotHeroArea: {
    flex: 1,
    minHeight: 250,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  mascotHalo: { position: 'absolute', width: 196, height: 196, borderRadius: 98 },
  mascotWrap: { width: 236, height: 236, alignItems: 'center', justifyContent: 'center' },
  mascotFrameViewport: { width: MASCOT_FRAME_SIZE, height: MASCOT_FRAME_SIZE, overflow: 'hidden' },
  mascotSpriteSheet: { width: MASCOT_FRAME_SIZE * 2, height: MASCOT_FRAME_SIZE * 2 },
  mascotSpriteImage: { width: MASCOT_FRAME_SIZE * 2, height: MASCOT_FRAME_SIZE * 2 },
  actionsSection: { width: '100%', maxWidth: 440, alignSelf: 'center', marginBottom: 0 },
  quickActions: { gap: 1 },
  quickAction: {
    minHeight: 48,
    borderRadius: 20,
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  quickActionText: { flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '500' },
  messageList: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 16, paddingBottom: 12 },
  messageRow: { width: '100%', flexDirection: 'row' },
  userMessageRow: { justifyContent: 'flex-end' },
  assistantMessageRow: { justifyContent: 'flex-start' },
  assistantMessageGroup: { width: '100%', maxWidth: 680, alignItems: 'flex-start', gap: 3 },
  assistantReplyBubble: {
    width: '92%',
    alignSelf: 'flex-start',
    borderRadius: 32,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  assistantReplyActions: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 8 },
  assistantActionButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  messageBubble: { maxWidth: '88%', borderRadius: 27, paddingHorizontal: 16, paddingVertical: 12 },
  userMessageBubble: {
    borderRadius: 32,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 15,
    gap: 8,
  },
  userAttachmentList: { gap: 7 },
  userImageAttachment: { width: 190, height: 136, maxWidth: '100%', borderRadius: 20 },
  userFileAttachment: {
    maxWidth: 230,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  userFileAttachmentName: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
  messageText: { fontSize: 15, lineHeight: 23 },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 8 },
  thinkingText: { fontSize: 13, lineHeight: 19 },
  chatError: { width: '100%', maxWidth: 560, alignSelf: 'center', fontSize: 12, lineHeight: 18, paddingHorizontal: 8 },
  composerArea: { width: '100%', paddingHorizontal: 16, paddingTop: 12, alignItems: 'center', gap: 9, zIndex: 2 },
  composerAnchor: { width: '100%', maxWidth: 680, position: 'relative', zIndex: 10, overflow: 'visible' },
  composerContents: { width: '100%' },
  attachmentOverlay: { zIndex: 80, elevation: 80 },
  drawerOverlay: { zIndex: 100, elevation: 100 },
  attachmentMenu: {
    position: 'absolute',
    width: 280,
    maxWidth: '100%',
    borderRadius: 28,
    borderCurve: 'continuous',
    zIndex: 81,
    elevation: 81,
    shadowOpacity: 0.24,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
  },
  attachmentMenuGlass: { borderRadius: 28, shadowOpacity: 0, elevation: 0 },
  attachmentMenuContents: { width: '100%', padding: 8 },
  attachmentMenuHeader: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  attachmentMenuHeading: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: '600', letterSpacing: -0.2 },
  toolMenuBackButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  toolMenuItem: {
    width: '100%',
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 2,
    paddingVertical: 3,
    borderRadius: 16,
  },
  disabledToolMenuItem: { opacity: 0.62 },
  toolMenuIcon: { width: 33, height: 33, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  toolMenuCopy: { flex: 1, minWidth: 0, gap: 1 },
  toolMenuTitle: { fontSize: 14, lineHeight: 19, fontWeight: '500' },
  toolMenuDetail: { fontSize: 10, lineHeight: 14 },
  pluginMenuNote: { fontSize: 10, lineHeight: 14, paddingHorizontal: 4, paddingTop: 4 },
  composer: {
    width: '100%',
    maxWidth: 680,
    minHeight: 62,
    borderRadius: 34,
    paddingHorizontal: 7,
    paddingVertical: 7,
    elevation: 1,
  },
  pendingAttachments: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingTop: 2, paddingBottom: 8 },
  pendingAttachmentChip: {
    minWidth: 56,
    maxWidth: 176,
    height: 56,
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 16,
    overflow: 'visible',
  },
  pendingImageThumbnail: { width: 56, height: 56, borderRadius: 15 },
  pendingFileThumbnail: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pendingAttachmentName: { maxWidth: 105, fontSize: 12, lineHeight: 16, paddingRight: 12 },
  removeAttachmentButton: { position: 'absolute', top: -5, right: -5, width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  composerRow: { width: '100%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 5 },
  messageInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    maxHeight: 92,
    fontSize: 16,
    lineHeight: 23,
    paddingHorizontal: 3,
    paddingVertical: 9,
    textAlignVertical: 'center',
  },
  composerToolButton: { width: 40, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  disabledButton: { opacity: 0.7 },
  disclaimer: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    paddingHorizontal: 17,
    overflow: 'hidden',
    borderTopRightRadius: 30,
    borderBottomRightRadius: 30,
    shadowOpacity: 0.2,
    shadowRadius: 22,
    shadowOffset: { width: 8, height: 0 },
    zIndex: 101,
    elevation: 101,
  },
  drawerGlass: { borderTopRightRadius: 30, borderBottomRightRadius: 30, borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  drawerHeader: {
    width: '100%',
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 26,
  },
  drawerBrand: { flexDirection: 'row', alignItems: 'center' },
  drawerWordmark: { fontSize: 18, lineHeight: 23, fontWeight: '700', letterSpacing: -0.3 },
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
  recentConversationList: { gap: 2, paddingTop: 2, paddingBottom: 8 },
  conversationScroll: { flex: 1 },
  projectBannerRow: { alignItems: 'center', paddingHorizontal: 16, paddingBottom: 6 },
  projectBanner: { maxWidth: 360, borderRadius: 18, flexDirection: 'row', alignItems: 'center' },
  projectBannerMain: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 13, paddingRight: 4, paddingVertical: 8 },
  projectBannerName: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  projectBannerMeta: { fontSize: 12 },
  projectBannerClose: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: 3 },
  projectRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderCurve: 'continuous' },
  projectRowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingLeft: 4 },
  projectRowCopy: { flex: 1, gap: 1 },
  projectRowMeta: { fontSize: 11 },
  projectEditButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  newProjectButton: { marginTop: 14, paddingHorizontal: 18, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  newProjectButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  recentConversationItem: {
    width: '100%',
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    borderRadius: 13,
  },
  recentConversationTitle: { flex: 1, fontSize: 13, lineHeight: 18 },
  emptyIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontSize: 13, lineHeight: 19, fontWeight: '600', textAlign: 'center' },
  emptyDescription: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  drawerUtilities: { width: '100%', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  pressed: { opacity: 0.68 },
});
