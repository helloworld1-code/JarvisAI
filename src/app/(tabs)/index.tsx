import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  DevSettings,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type PressableStateCallbackType,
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
import { router, useFocusEffect } from 'expo-router';
import Head from 'expo-router/head';

import { AccountMenu } from '@/components/account-menu';
import { CodeFolderNote } from '@/components/chat/code-folder-note';
import { CodePanel, SessionInfoSheet, type SideTab } from '@/components/chat/code-panel';
import { CodeStatusPill, CodeWorkSummary, CodeWorkView, type CodeStatus } from '@/components/chat/code-work';
import { canOpenFolder, closeFolder, openFolder, pickFolder, subscribeToFolder } from '@/lib/code/folder';
import {
  CODE_MODES,
  answerChange,
  codeModeInfo,
  keepChanges,
  runCodeTask,
  saveCodeMode,
  savedCodeMode,
  undoChanges,
  undoable,
  type CodeMode,
  type CodeWork,
} from '@/lib/code/task';
import { canUseDesktopFolder } from '@/lib/code/desktop-folder';
import { isDesktopApp } from '@/lib/desktop-signin';
import { ChatActionsSheet, type ChatActionsTarget } from '@/components/chat/chat-actions-sheet';
import { WorkspaceSwitch } from '@/components/chat/workspace-switch';
import { personalInstructions, usePreferences, usePreferencesLoaded } from '@/lib/preferences';
import { DotGrid } from '@/components/dot-grid';
import { appAlert } from '@/components/app-dialog';
import { AssistantMarkdown } from '@/components/assistant-markdown';
import { PipPeekCard, useStableColorScheme } from '@/components/auth/auth-ui';
import { ComposerOptions } from '@/components/chat/composer-options';
import { ThinkingIndicator } from '@/components/chat/thinking-indicator';
import { PlanCard, researchReplyText } from '@/components/chat/plan-card';
import { SourcesButton } from '@/components/chat/sources-button';
import { SourcesSheet } from '@/components/chat/sources-sheet';
import { AUTO_MODEL_ID, getModelChoice, modelForMessage, modelName } from '@/lib/jarvis-models';
import { ReplyActionButton } from '@/components/chat/reply-action-button';
import { ReplyIcon } from '@/components/chat/reply-icons';
import { replyLanguage } from '@/lib/speaking-voice';
import { usePip } from '@/components/pip/use-pip';
import { GlassBackdrop, glassSurface, useGlassMode } from '@/components/glass';
import { Surface } from '@/components/pip-surface';
import { DotWave } from '@/components/voice/dot-wave';
import { FONT, PALETTE, useHydrated } from '@/theme/pip';
import { ProjectEditorSheet, type ProjectDraft } from '@/components/project-editor-sheet';
import { VoiceModeOverlay, type VoiceTurnResult } from '@/components/voice-mode-overlay';
import { useChatHistory } from '@/hooks/use-chat-history';
import { useChatProjects } from '@/hooks/use-chat-projects';
import { useSavedReplies } from '@/context/saved-replies';
import { subscribeToOpenChat } from '@/lib/open-chat-request';
import { replySourceKey } from '@/lib/saved-replies';
import { createConversationId, onHistoryCleared, type Workspace } from '@/lib/chat-history';
import { API_URL } from '@/lib/api-url';
import { authClient } from '@/lib/auth-client';
import { greeting, useDayPart } from '@/lib/greeting';
import { fetchProfile } from '@/lib/profile';
import {
  MAX_VOICE_RECORDING_MS,
  MicrophonePermissionError,
  formatRecordingDuration,
  normalizeMicLevel,
  useVoiceRecorder,
} from '@/hooks/use-voice-recorder';
import {
  ReplyStoppedError,
  RunDetachedError,
  streamJarvisReply,
  type ChatAttachment,
  type ChatTurn,
  type CitedSource,
  type ReplyProgress,
} from '@/lib/jarvis-chat';
import { catchUpRun, stopResearchRun } from '@/lib/research-run';
import { transcribeRecording } from '@/lib/jarvis-voice';
import { markdownToPlainText } from '@/lib/markdown-text';
import { readPickedTextFile } from '@/lib/read-picked-text';
import { LoadingDots } from '@/components/loading/loading-dots';

/** React Native Web reports hover to Pressable styles; React Native's types leave it out */
// true only on the web with a mouse or trackpad (CSS "hover: hover"); touch screens such as iPad can't hover
const hoverQuery = () =>
  Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(hover: hover) and (pointer: fine)')
    : null;
const subscribeHover = (onChange: () => void) => {
  const query = hoverQuery();
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
};
const getCanHover = () => hoverQuery()?.matches ?? false;
const getServerCanHover = () => false;

/** "Thought for 6s" (or "Thought for a moment" under a second) */
const thoughtLabel = (ms?: number) => {
  const seconds = Math.round((ms ?? 0) / 1000);
  return seconds < 1 ? 'Thought for a moment' : `Thought for ${seconds}s`;
};

const isHovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

type NavigationItem = 'New chat' | 'Search' | 'Projects' | 'Library' | 'Settings';
type SavedConversation = { id: string; title: string; messages: ChatTurn[]; projectId?: string | null; updatedAt?: string };

const DAY = 24 * 60 * 60 * 1000;

/** Splits chats (newest first) into Today, Yesterday, Previous 7 days, Previous 30 days and Older */
function groupByDate<T extends { updatedAt?: string }>(items: T[]): { label: string; items: T[] }[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const time = item.updatedAt ? Date.parse(item.updatedAt) : Date.now();
    const label =
      time >= today ? 'Today'
        : time >= today - DAY ? 'Yesterday'
          : time >= today - 7 * DAY ? 'Previous 7 days'
            : time >= today - 30 * DAY ? 'Previous 30 days'
              : 'Older';
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}
const USE_NATIVE_DRIVER = Platform.OS !== 'web';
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
  | 'wifi.slash'
  | 'chevron.right'
  | 'chevron.down'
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
  | 'mic.slash'
  | 'bookmark'
  | 'bookmark.fill'
  | 'magnifyingglass'
  | 'trash'
  | 'sidebar.right'
  | 'info.circle'
  | 'ellipsis';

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
  'wifi.slash': 'wifi_off',
  'arrow.up': 'arrow_upward',
  plus: 'add',
  mic: 'mic',
  folder: 'folder',
  'chevron.right': 'chevron_right',
  'chevron.down': 'expand_more',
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
  bookmark: 'bookmark_border',
  'bookmark.fill': 'bookmark',
  'sidebar.right': 'view_sidebar',
  'info.circle': 'info',
  magnifyingglass: 'search',
  trash: 'delete',
  ellipsis: 'more_horiz',
} satisfies Record<IconName, AndroidSymbol>;

/** Earlier turns sent with a new message: the last 14, long earlier replies shortened, and the oldest dropped
 * until it fits what the server takes (36,000 characters in all), so a long reply never blocks the next message */
const HISTORY_TURN_LIMIT = 8000;
const HISTORY_TOTAL_LIMIT = 30000;
function historyForRequest(turns: ChatTurn[]): ChatTurn[] {
  // a reply whose research is still running has no text yet, so it isn't part of the conversation
  const said = turns.filter((turn) => turn.role === 'user' || turn.content.trim());
  const recent = said.slice(-14).map((turn, index, all) => {
    if (index === all.length - 1) return turn;
    const content = turn.content.length > HISTORY_TURN_LIMIT ? `${turn.content.slice(0, HISTORY_TURN_LIMIT)}…` : turn.content;
    // a reply that cited the web says so, so a question that follows it is looked up too
    return { role: turn.role, content, ...(turn.sources?.length ? { sources: turn.sources } : {}) };
  });
  const size = (turn: ChatTurn) =>
    turn.content.length + (turn.attachments ?? []).reduce((sum, item) => sum + ('text' in item && typeof item.text === 'string' ? item.text.length : 0), 0);
  let total = recent.reduce((sum, turn) => sum + size(turn), 0);
  while (recent.length > 1 && total > HISTORY_TOTAL_LIMIT) total -= size(recent.shift()!);
  // the history should start with one of your messages
  while (recent.length > 1 && recent[0]!.role !== 'user') recent.shift();
  return recent;
}

export default function HomeScreen() {
  const dark = useStableColorScheme() === 'dark';
  // Liquid Glass (iOS 26+), frosted glass (Apple browsers) or solid, for every surface on this screen
  const glass = useGlassMode();
  const [composerFocused, setComposerFocused] = useState(false);
  const networkState = useNetworkState();
  const [networkProbeFailed, setNetworkProbeFailed] = useState(false);
  // bumped by the offline bubble to check the connection again right away
  const [networkRecheck, setNetworkRecheck] = useState(0);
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
  // Jarvis Chat or Jarvis Code: each has its own chats, and Code answers with programming instructions
  // null until you switch or open a chat: then the side from Settings → General (Jarvis Chat unless changed)
  // Settings → General picks the side once, when this visit starts: changing it later never moves the open chat
  const preferences = usePreferences();
  const preferencesLoaded = usePreferencesLoaded();
  const [workspaceChoice, setWorkspace] = useState<Workspace | null>(null);
  const [startingWorkspace, setStartingWorkspace] = useState<Workspace | null>(null);
  if (startingWorkspace === null && preferencesLoaded) setStartingWorkspace(preferences.defaultWorkspace);
  const workspace: Workspace = workspaceChoice ?? startingWorkspace ?? 'chat';
  // Jarvis Code's project folder (Chrome and Edge on a computer), its permission mode, and the task running now
  const codeFolder = useSyncExternalStore(subscribeToFolder, openFolder, () => null);
  // the mode you picked last in this browser (only drawn once a folder is open, so the server's page needn't know it)
  const [codeMode, setCodeModeState] = useState<CodeMode>(savedCodeMode);
  const codeModeRef = useRef<CodeMode>(codeMode);
  const [codeLive, setCodeLive] = useState<{ work: CodeWork; reply: string } | null>(null);
  // the session panel: docked beside the chat on very wide screens (you can hide it), sliding over the chat on
  // smaller wide screens, and a sheet from the bottom on narrow ones; with the file open in its editor
  const [panelShown, setPanelShown] = useState(true);
  const [sideOpen, setSideOpen] = useState(false);
  const [sideTab, setSideTab] = useState<SideTab>('files');
  const [codeEditing, setCodeEditing] = useState<string | null>(null);
  // Keep makes a reply's changes final, which the chat doesn't store: this redraws it
  const [, setKeptCount] = useState(0);
  // the server-rendered page can't know the browser, so this waits until the page is running
  const hydrated = useHydrated();
  // in the Mac and Windows app only from 11.1, where the folder opens in this window (older apps use their Code window)
  const folderSupported = hydrated && canOpenFolder() && (!isDesktopApp() || canUseDesktopFolder());
  const [showAllChats, setShowAllChats] = useState(false);
  const projectStore = useChatProjects();
  const savedReplies = useSavedReplies();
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
  const [chatQuery, setChatQuery] = useState('');
  const [hoveredReply, setHoveredReply] = useState<number | null>(null);
  const [hoveredChat, setHoveredChat] = useState<string | null>(null);
  // the sidebar's search box, opened by its Search row (or Cmd/Ctrl+K on the web)
  const [searchOpen, setSearchOpen] = useState(false);
  const [recentsCollapsed, setRecentsCollapsed] = useState(false);
  // the chat whose "⋯" menu is open (Rename, Move to project, Delete)
  const [chatActions, setChatActions] = useState<ChatActionsTarget | null>(null);
  const [message, setMessage] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [attachmentMenuPosition, setAttachmentMenuPosition] = useState<{ left: number; bottom: number } | null>(null);
  const [isPreparingAttachment, setIsPreparingAttachment] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  // a reply being written: the model's thinking, then its answer (see streamJarvisReply)
  const [liveReply, setLiveReply] = useState<ReplyProgress | null>(null);
  const [liveModelLabel, setLiveModelLabel] = useState('a free model');
  // the pages an answer cites, while their list is open
  const [sourcesShown, setSourcesShown] = useState<CitedSource[] | null>(null);
  // the last reply that failed, so its message can offer Retry
  const [replyError, setReplyError] = useState<string | null>(null);
  // cancels the reply being written (the send button turns into Stop)
  const replyAbortRef = useRef<AbortController | null>(null);
  const replyEndedAt = useRef(0);
  const [expandedThoughts, setExpandedThoughts] = useState<Set<number>>(() => new Set());
  const voiceInput = useVoiceRecorder();
  const { stop: stopVoiceInput } = voiceInput;
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const composerAnchorRef = useRef<ComponentRef<typeof View>>(null);
  const messageListRef = useRef<FlatList<ChatTurn>>(null);
  // set when a saved chat opens: its rows lay out over a few frames, so keep jumping to the latest message until
  // they settle (a short window, so it never fights someone scrolling up)
  const jumpToLatest = useRef(false);
  // After you send, your message moves to the top of the chat and Jarvis's reply grows below it (it isn't pushed out
  // of view). The space under the last exchange is filled so the message can sit at the top; heights are measured.
  const [pinned, setPinned] = useState<{ index: number; content: string } | null>(null);
  const [listHeight, setListHeight] = useState(0);
  const [pinnedHeights, setPinnedHeights] = useState({ user: 0, reply: 0, live: 0 });
  const measurePinned = (part: 'user' | 'reply' | 'live', height: number) =>
    setPinnedHeights((current) => (Math.abs(current[part] - height) < 1 ? current : { ...current, [part]: height }));
  // set when you send; the chat scrolls your message to the top as the room under it settles (for a moment only)
  const scrollAfterSend = useRef(false);
  const pinScrollUntil = useRef(0);
  const requestGeneration = useRef(0);
  const conversationIdCounter = useRef(0);
  const drawerProgress = useMemo(() => new Animated.Value(0), []);
  const activeMessages = incognitoMode ? incognitoMessages : normalMessages;
  // The menu lists this workspace's chats (Chat or Code); inside a project, only that project's.
  const workspaceConversations = chatHistory.conversations.filter((conversation) => (conversation.mode ?? 'chat') === workspace);
  const visibleConversations: SavedConversation[] = incognitoMode
    ? temporaryConversations
    : activeProjectId
      ? workspaceConversations.filter((conversation) => conversation.projectId === activeProjectId)
      : workspaceConversations;
  const hasConversation = activeMessages.length > 0;
  const searchQuery = chatQuery.trim().toLowerCase();
  const searchedConversations = searchQuery
    ? visibleConversations.filter((conversation) => conversation.title.toLowerCase().includes(searchQuery))
    : visibleConversations;
  const lastReplyIndex = activeMessages.map((turn) => turn.role).lastIndexOf('assistant');
  const canHover = useSyncExternalStore(subscribeHover, getCanHover, getServerCanHover);
  // Pip only animates while he is on screen: the empty home, not a conversation, voice mode or the open menu
  const pip = usePip({ active: !hasConversation && !voiceModeOpen && !drawerOpen });

  // the home greeting: "Good morning Dwen, what can I do for you?", by this device's clock
  const dayPart = useDayPart();
  const { data: session } = authClient.useSession();
  const [profileFirstName, setProfileFirstName] = useState('');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      // the permission mode, if it was changed in Settings while you were away
      const mode = savedCodeMode();
      codeModeRef.current = mode;
      setCodeModeState(mode);
      // your name from Edit profile, refreshed when you come back to this screen
      void fetchProfile()
        .then((profile) => {
          if (active) setProfileFirstName(profile.fullName.trim().split(/\s+/)[0] ?? '');
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, []),
  );
  // otherwise the account's name, unless it was only made from the email address (e.g. "dwenrojas1")
  const accountName = session?.user.name?.trim() ?? '';
  const accountFirstName = accountName && accountName !== session?.user.email?.split('@')[0] ? (accountName.split(/\s+/)[0] ?? '') : '';
  const firstName = profileFirstName || accountFirstName;

  // the offline bubble: reload the site on the web, the app while developing, and otherwise check again and refresh
  const reloadJarvis = () => {
    pip.poke();
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.location.reload();
      return;
    }
    if (__DEV__) {
      DevSettings.reload();
      return;
    }
    setNetworkProbeFailed(false);
    setNetworkRecheck((count) => count + 1);
  };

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

  // the Pip look (see src/theme/pip.ts); the keys are the screen's long-standing colour roles
  const colors = useMemo(() => {
    const p = dark ? PALETTE.dark : PALETTE.light;
    return {
      background: p.page,
      glow: p.glow,
      surface: p.card,
      // the sidebar (desktop) and slide-out menu (phones) sit a step darker than the canvas
      sidebar: p.sidebar,
      surfaceElevated: p.card,
      composer: p.card,
      primaryText: p.ink,
      secondaryText: p.muted,
      tertiaryText: p.faint,
      accent: p.ink,
      accentSoft: p.field,
      accentText: p.ink,
      icon: p.ink,
      border: p.rim,
      scrim: p.scrim,
      sendDisabled: p.field,
      sendDisabledIcon: p.faint,
      shadow: p.shadow,
      buttonText: p.buttonText,
      error: p.error,
      errorFill: p.errorFill,
      warning: p.warning,
    };
  }, [dark]);

  // Pip reacts to the chat: he reads while you type, covers his eyes in a temporary chat, and while offline his
  // screen turns red with a slashed Wi-Fi symbol
  useEffect(() => {
    pip.focus(incognitoMode ? 'secret' : composerFocused ? 'email' : 'none');
  }, [pip, incognitoMode, composerFocused]);
  useEffect(() => {
    pip.setOffline(!isOnline);
  }, [pip, isOnline]);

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
    // Jarvis's own server answers /health (API_URL: on a phone in development, localhost is already swapped for the
    // computer's address, so the phone checks the real server and not itself)
    const apiUrl = API_URL;
    if (networkState.isConnected === false) {
      return;
    }
    if (!apiUrl) return;

    // iOS reports internet reachability as the same value as connectivity, so
    // probe Jarvis's own server to catch Wi-Fi links without internet.
    let active = true;
    let controller: AbortController | null = null;
    const checkNetwork = async () => {
      if (controller) return;
      const nextController = new AbortController();
      controller = nextController;
      const timeout = setTimeout(() => nextController.abort(), 3500);
      try {
        // the server lets the web app read this; any answer at all means the internet is there
        await fetch(`${apiUrl}/health`, { method: 'GET', cache: 'no-store', signal: nextController.signal });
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
  }, [networkState.isConnected, networkRecheck]);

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

  // when the keyboard opens during a conversation, keep the latest messages in view above the composer
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      messageListRef.current?.scrollToEnd({ animated: true });
    });
    return () => subscription.remove();
  }, []);

  // the pin only counts for the last exchange of the chat on screen (opening another chat drops it)
  const pinnedIndex =
    pinned && pinned.index >= activeMessages.length - 2 && activeMessages[pinned.index]?.role === 'user' && activeMessages[pinned.index]?.content === pinned.content
      ? pinned.index
      : null;
  // room under the pinned exchange, so your message can sit at the top of the chat while the reply is short
  const LIST_GAP = 16;
  const LIST_PADDING = 14 + 20;
  const pinnedTail =
    pinnedHeights.user + LIST_GAP + (pinnedHeights.reply ? pinnedHeights.reply + LIST_GAP : 0) + pinnedHeights.live;
  const pinSpace = pinnedIndex !== null && pinnedHeights.user > 0 && listHeight > 0 ? Math.max(0, listHeight - LIST_PADDING - pinnedTail) : 0;

  const pinReady = pinnedIndex !== null && pinnedHeights.user > 0 && listHeight > 0;
  /** Called when the chat's height changes: right after you send, keeps your message at the top while it settles */
  const keepPinnedMessageOnTop = () => {
    if (!pinReady) return;
    const now = Date.now();
    if (scrollAfterSend.current) {
      scrollAfterSend.current = false;
      pinScrollUntil.current = now + 900;
    }
    // scroll to the message itself (not the end), so it lines up with the top padding exactly like the first message
    if (now < pinScrollUntil.current && pinnedIndex !== null)
      messageListRef.current?.scrollToIndex({ index: pinnedIndex, viewPosition: 0, viewOffset: 14, animated: false });
  };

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

  // The chat you were last in on each side, while the app stays open (not saved anywhere: closing the app or page
  // forgets it, and you start in a new chat)
  const lastChatIn = useRef<Record<Workspace, string | null>>({ chat: null, code: null });

  // switching between Jarvis Chat and Jarvis Code goes back to the chat you were last in over there, or a new one
  const changeWorkspace = (next: Workspace) => {
    if (next === workspace) return;
    if (!incognitoMode) lastChatIn.current[workspace] = activeConversationId;
    const backTo = incognitoMode ? null : lastChatIn.current[next];
    const conversation = backTo ? chatHistory.conversations.find((item) => item.id === backTo) : undefined;
    if (conversation && (conversation.mode ?? 'chat') === next) openChatById(conversation.id);
    else {
      startNewChat();
      setWorkspace(next);
    }
    setChatQuery('');
    setShowAllChats(false);
  };

  const startNewChat = () => {
    requestGeneration.current += 1;
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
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

  // Cmd/Ctrl+K opens the chat search in the sidebar (the drawer on narrow windows) and puts the cursor in it; not
  // while another screen (Settings) is open on top
  const screenFocused = useRef(true);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  useFocusEffect(
    useCallback(() => {
      screenFocused.current = true;
      return () => {
        screenFocused.current = false;
      };
    }, []),
  );
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (!screenFocused.current) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowProjects(false);
        setSearchOpen(true);
        if (window.innerWidth < 1024) setDrawerOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Settings → Delete all chats: leave the open chat too, without saving it again
  useEffect(
    () =>
      onHistoryCleared(() => {
        requestGeneration.current += 1;
        setIsSending(false);
        setChatError(null);
        setNormalMessages([]);
        setActiveConversationId(null);
      }),
    [],
  );

  // deleting asks first; it removes the chat from this device and from your account (so every device)
  const confirmDeleteConversation = (conversation: SavedConversation) => {
    const remove = () => {
      if (incognitoMode) {
        setTemporaryConversations((current) => current.filter((item) => item.id !== conversation.id));
        return;
      }
      chatHistory.deleteConversation(conversation.id);
      if (conversation.id === activeConversationId) {
        // leave the deleted chat without saving it again
        requestGeneration.current += 1;
        setIsSending(false);
        setChatError(null);
        setNormalMessages([]);
        setActiveConversationId(null);
      }
    };
    const title = conversation.title || 'this chat';
    appAlert('Delete chat?', `\u201c${title}\u201d will be removed from all your devices. This can\u2019t be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  };

  const toggleIncognito = () => {
    requestGeneration.current += 1;
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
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
    jumpToLatest.current = true;
    setTimeout(() => {
      jumpToLatest.current = false;
    }, 1500);
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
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
      saveConversation(branchId, `${conversationTitle(branchMessages)} (branch)`, branchMessages, activeProjectId, workspace);
    }
    setMessage('');
    setPendingAttachments([]);
    setAttachmentMenuOpen(false);
    setChatError(null);
    setIsSending(false);
    inputRef.current?.focus();
  };

  const copyReply = async (replyKey: string, content: string) => {
    try {
      const copied = await Clipboard.setStringAsync(markdownToPlainText(content));
      if (!copied) {
        appAlert('Copy unavailable', 'Your browser could not copy this reply.');
        return;
      }
      setCopiedReplyKey(replyKey);
      setTimeout(() => setCopiedReplyKey((current) => current === replyKey ? null : current), 1800);
    } catch {
      appAlert('Copy unavailable', 'Jarvis could not copy this reply.');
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
        appAlert(
          copied ? 'Reply copied' : 'Sharing unavailable',
          copied ? 'This browser does not offer a share sheet, so the reply was copied.' : 'Your browser could not share or copy this reply.',
        );
        return;
      }
      await Share.share({ message: plainText, title: 'Jarvis response' }, { dialogTitle: 'Share Jarvis response' });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      appAlert('Share unavailable', 'Jarvis could not open the share menu.');
    }
  };

  const searchWebForReply = async (content: string) => {
    const query = markdownToPlainText(content).slice(0, 180).trim();
    if (!query) return;
    try {
      await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
    } catch {
      appAlert('Search unavailable', 'Jarvis could not open web search.');
    }
  };

  const chooseNavigation = (item: NavigationItem) => {
    if (item === 'New chat') {
      startNewChat();
      return;
    }
    if (item === 'Search') {
      setShowProjects(false);
      setSearchOpen((open) => {
        if (open) setChatQuery('');
        return !open;
      });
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
    if (item === 'Library') {
      router.push('/library');
      return;
    }
    appAlert(item, 'This section is not available yet.');
  };

  // The Library's "Open chat" lands here, switching out of incognito if needed.
  const openChatById = (conversationId: string) => {
    const conversation = chatHistory.conversations.find((item) => item.id === conversationId);
    if (!conversation) {
      appAlert('Chat not found', 'This chat has not reached this device yet. Try again in a moment.');
      return;
    }
    requestGeneration.current += 1;
    if (incognitoMode) {
      setIncognitoMode(false);
      setIncognitoMessages([]);
      setTemporaryConversations([]);
    }
    setNormalMessages([...conversation.messages]);
    setActiveConversationId(conversation.id);
    setActiveProjectId(conversation.projectId ?? null);
    // a Code chat opens in Jarvis Code, a normal chat in Jarvis Chat
    setWorkspace(conversation.mode ?? 'chat');
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
    setIsSending(false);
    setDrawerOpen(false);
  };
  const openChatByIdRef = useRef(openChatById);
  useEffect(() => {
    openChatByIdRef.current = openChatById;
  });
  useEffect(() => subscribeToOpenChat((conversationId) => openChatByIdRef.current(conversationId)), []);

  // Saving needs a saved chat to point back to, so incognito replies can't be saved.
  const toggleSavedReply = (index: number, content: string) => {
    if (incognitoMode || !activeConversationId) return;
    const sourceKey = replySourceKey(activeConversationId, index);
    if (savedReplies.isSaved(sourceKey)) {
      savedReplies.removeReply(sourceKey);
      return;
    }
    const title = chatHistory.conversations.find((conversation) => conversation.id === activeConversationId)?.title
      ?? conversationTitle(activeMessages);
    savedReplies.saveReply({ sourceKey, conversationId: activeConversationId, conversationTitle: title, content });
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
      setMessage('');
      setChatError('Type what you want to search, then choose + → Plugins → Search the web.');
      return;
    }
    setAttachmentMenuOpen(false);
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
  // `retry` asks again for the reply to your last message, after it failed
  // ---- Jarvis Code with a project folder open: tasks run here in the chat (src/lib/code/task.ts)
  const codeActive = workspace === 'code' && folderSupported;
  const setCodeMode = (next: CodeMode) => {
    codeModeRef.current = next;
    setCodeModeState(next);
    saveCodeMode(next);
  };
  const pickCodeFolder = async () => {
    setChatError(null);
    try {
      await pickFolder();
    } catch (error) {
      setChatError(`The folder couldn’t be opened: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  /** Sends your message as a task in the open folder: Jarvis reads, searches and edits files there, step by step */
  const sendCodeTask = async (
    content: string,
    attachments: ChatAttachment[],
    unanswered: ChatTurn | undefined,
    currentMessages: ChatTurn[],
    temporary: boolean,
    /** typed in the message box (not spoken, nor sent by a button such as the plan card's), so the box is emptied */
    typed: boolean,
  ): Promise<VoiceTurnResult> => {
    const folder = openFolder();
    if (!folder) return { ok: false, error: 'Open a project folder first.' };
    if (attachments.some((item) => item.kind === 'image')) {
      const error = 'With a project folder open, Jarvis Code reads text only. Remove the image, or close the folder to ask about it.';
      setChatError(error);
      return { ok: false, error };
    }
    // attached text files go along with your message
    const attachedText = attachments
      .map((item) => (item.kind === 'text' && item.text ? `\n\nAttached file ${item.name}:\n${item.text}` : ''))
      .join('');
    const taskText = `${content}${attachedText}`.slice(0, 4_000);
    const nextMessages: ChatTurn[] = unanswered
      ? currentMessages
      : [...currentMessages, { role: 'user', content, ...(attachments.length > 0 ? { attachments } : {}) }];
    const requestId = ++requestGeneration.current;
    const conversationId = temporary ? null : (activeConversationId ?? createConversationId());
    if (conversationId) {
      if (!activeConversationId) setActiveConversationId(conversationId);
      saveConversation(conversationId, conversationTitle(nextMessages), nextMessages, activeProjectId, workspace);
    }
    if (!unanswered && typed) {
      setMessage('');
      setPendingAttachments([]);
    }
    setAttachmentMenuOpen(false);
    setChatError(null);
    setReplyError(null);
    setModelNotice(null);
    setLiveReply(null);
    setIsSending(true);
    setPinned({ index: nextMessages.length - 1, content: nextMessages[nextMessages.length - 1]?.content ?? '' });
    setPinnedHeights({ user: 0, reply: 0, live: 0 });
    scrollAfterSend.current = true;
    pip.setStatus('loading');
    Keyboard.dismiss();
    if (temporary) setIncognitoMessages(nextMessages);
    else setNormalMessages(nextMessages);

    const controller = new AbortController();
    replyAbortRef.current = controller;
    try {
      const { work, reply } = await runCodeTask({
        chatId: conversationId,
        earlier: nextMessages.slice(0, -1),
        text: taskText,
        folder,
        mode: () => codeModeRef.current,
        signal: controller.signal,
        onUpdate: (liveWork, liveText) => {
          if (requestGeneration.current === requestId) setCodeLive({ work: liveWork, reply: liveText });
        },
      });
      const withReply: ChatTurn[] = [...nextMessages, { role: 'assistant', content: reply, work }];
      if (conversationId) saveConversation(conversationId, conversationTitle(withReply), withReply);
      pip.setStatus(work.status === 'failed' ? 'idle' : 'success');
      setTimeout(() => pip.setStatus('idle'), 1400);
      if (requestGeneration.current !== requestId) return { ok: false, error: 'This conversation changed.' };
      if (temporary) setIncognitoMessages(withReply);
      else setNormalMessages(withReply);
      return reply ? { ok: true, reply } : { ok: false, error: work.status === 'stopped' ? 'Stopped.' : 'Jarvis didn’t finish this task.' };
    } finally {
      if (requestGeneration.current === requestId) {
        setIsSending(false);
        setCodeLive(null);
      }
      replyAbortRef.current = null;
      replyEndedAt.current = Date.now();
    }
  };

  /** The plan card's answer: carry the plan out in that mode, or keep planning */
  /** Opens the session panel (or sheet) on a tab, with a file in its editor if one is given */
  const showSide = (tab: SideTab, file: string | null = null) => {
    setSideTab(tab);
    setCodeEditing(file);
    // wide screens: a third column beside the chat; phones: a sheet
    if (width >= 1024) setPanelShown(true);
    else setSideOpen(true);
  };
  const toggleSide = () => (width >= 1024 ? setPanelShown((shown) => !shown) : setSideOpen((open) => !open));

  /** Always allow on a change card: allows it and switches to Accept edits, so Jarvis stops asking */
  const alwaysAllow = (itemId: string, note?: string) => {
    setCodeMode('acceptEdits');
    setModelNotice('Accept edits is on: Jarvis now changes files without asking. Switch back with the mode button or Shift+Tab.');
    answerChange(itemId, true, note);
  };

  /** The ids of a reply's changes that were made (and not undone) */
  const madeChanges = (work: CodeWork) =>
    work.items.filter((item) => item.kind === 'change' && (item.state === 'allowed' || item.state === 'auto')).map((item) => item.id);

  /** Undo under a reply: puts its files back, marks its changes undone and saves the chat */
  const undoReply = async (index: number) => {
    const turn = activeMessages[index];
    if (!turn?.work) return;
    const { undone, leftAlone, deleteYourself } = await undoChanges(madeChanges(turn.work));
    if (undone.length) {
      const work: CodeWork = {
        ...turn.work,
        items: turn.work.items.map((item) => (item.kind === 'change' && undone.includes(item.id) ? { ...item, state: 'undone' as const } : item)),
      };
      const updated = activeMessages.map((item, position) => (position === index ? { ...item, work } : item));
      if (incognitoMode) setIncognitoMessages(updated);
      else {
        setNormalMessages(updated);
        if (activeConversationId) saveConversation(activeConversationId, conversationTitle(updated), updated);
      }
    }
    // what was undone shows under the reply; this says only what wasn't
    const notes = [
      leftAlone.length ? `Left alone because they changed since: ${[...new Set(leftAlone)].join(', ')}.` : '',
      deleteYourself.length ? `The app doesn’t delete files. Delete these new files yourself: ${[...new Set(deleteYourself)].join(', ')}.` : '',
    ].filter(Boolean);
    if (notes.length) setModelNotice(notes.join(' '));
    else if (!undone.length) setModelNotice('There was nothing left to undo.');
  };

  const carryOutPlan = (mode: CodeMode | null) => {
    if (!mode) {
      inputRef.current?.focus();
      return;
    }
    setCodeMode(mode);
    void sendMessage('Go ahead with the plan.');
  };

  const sendMessage = async (spokenText?: string, retry = false): Promise<VoiceTurnResult> => {
    const fromVoice = spokenText !== undefined;
    const mode = incognitoMode;
    const currentMessages = mode ? incognitoMessages : normalMessages;
    const unanswered = retry && currentMessages.at(-1)?.role === 'user' ? currentMessages.at(-1) : undefined;
    if (retry && !unanswered) return { ok: false, error: 'There is no message to try again.' };
    const content = unanswered ? unanswered.content : (fromVoice ? spokenText : message).trim();
    const attachments = unanswered ? (unanswered.attachments ?? []) : fromVoice ? [] : pendingAttachments;
    if (!isOnline) return { ok: false, error: 'You are offline. Reconnect to talk to Jarvis.' };
    if ((!content && attachments.length === 0) || isSending) {
      return { ok: false, error: 'Jarvis is still answering. Try again in a moment.' };
    }
    // a project folder is open in Jarvis Code: the message is a task in that folder
    if (codeActive && codeFolder && content) return sendCodeTask(content, attachments, unanswered, currentMessages, mode, !fromVoice);

    const nextMessages: ChatTurn[] = unanswered
      ? currentMessages
      : [...currentMessages, { role: 'user', content, ...(attachments.length > 0 ? { attachments } : {}) }];
    const messagesForRequest = historyForRequest(nextMessages);
    const requestId = ++requestGeneration.current;
    let startedAt = Date.now();
    // Normal chats are saved when sent and again when the reply arrives, so
    // nothing is lost if the reply fails or the app closes in between.
    const conversationId = mode ? null : (activeConversationId ?? createConversationId());
    if (conversationId) {
      if (!activeConversationId) setActiveConversationId(conversationId);
      saveConversation(conversationId, conversationTitle(nextMessages), nextMessages, activeProjectId, workspace);
    }
    if (!fromVoice && !unanswered) {
      setMessage('');
      setPendingAttachments([]);
    }
    setAttachmentMenuOpen(false);
    setChatError(null);
    setReplyError(null);
    setModelNotice(null);
    setLiveReply(null);
    setIsSending(true);
    // pin the message you just sent to the top of the chat
    setPinned({ index: nextMessages.length - 1, content: nextMessages[nextMessages.length - 1]?.content ?? '' });
    setPinnedHeights({ user: 0, reply: 0, live: 0 });
    scrollAfterSend.current = true;
    pip.setStatus('loading');
    Keyboard.dismiss();
    if (mode) setIncognitoMessages(nextMessages);
    else setNormalMessages(nextMessages);

    try {
      const chosenModel = modelForMessage(getModelChoice(), attachments.some((item) => item.kind === 'image'));
      setLiveModelLabel(chosenModel === AUTO_MODEL_ID ? 'a free model' : modelName(chosenModel));
      startedAt = Date.now();
      let answeredAt = 0;
      let runSaved = false;
      const controller = new AbortController();
      replyAbortRef.current = controller;
      const answer = await streamJarvisReply(messagesForRequest, {
        signal: controller.signal,
        model: chosenModel,
        mode: workspace,
        // research runs are saved on the server so a refresh can pick them up again: not in temporary chats
        runs: !mode,
        // most important first, so the 4,000-character limit only ever trims the end of your About you: the voice
        // language rule, then the project's instructions, then your settings (whose reply language voice replaces)
        instructions: [
          fromVoice && replyLanguage() ? `Reply only in ${replyLanguage()}, whatever language the user speaks.` : undefined,
          mode ? undefined : activeProject?.instructions,
          personalInstructions(fromVoice && replyLanguage() ? { ...preferences, replyLanguage: '' } : preferences),
        ]
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 4000) || undefined,
      }, (progress) => {
        if (progress.answer && !answeredAt) answeredAt = Date.now();
        if (requestGeneration.current === requestId) setLiveReply(progress);
        // a research run started: keep it with the chat, so after a refresh the app can follow it to the end
        if (progress.run && !runSaved && conversationId) {
          runSaved = true;
          const withRun: ChatTurn[] = [...nextMessages, { role: 'assistant', content: '', run: progress.run, sources: progress.sources }];
          saveConversation(conversationId, conversationTitle(withRun), withRun);
        }
      });
      const reply = answer.reply;
      // how long the model thought before it started answering
      const thoughtMs = (answeredAt || Date.now()) - startedAt;
      // say so when the picked model was busy or retired and Auto answered instead
      if (answer.fellBack && __DEV__) console.warn(`[jarvis] ${chosenModel} fell back: ${answer.fallbackReason}`);
      setModelNotice(
        answer.fellBack
          ? `${modelName(chosenModel)} ${answer.fallbackReason?.startsWith('429') ? 'is busy right now' : 'couldn\u2019t answer this time'}, so Auto answered with ${modelName(answer.model)}.`
          : null,
      );
      const withReply: ChatTurn[] = [
        ...nextMessages,
        {
          role: 'assistant',
          content: reply,
          ...(answer.thinking ? { thinking: answer.thinking, thoughtMs } : {}),
          ...(answer.sources.length ? { sources: answer.sources } : {}),
          ...(answer.run ? { run: answer.run } : {}),
        },
      ];
      // Keep the reply in history even if you switched chats while it was loading.
      if (conversationId) saveConversation(conversationId, conversationTitle(withReply), withReply);
      pip.setStatus('success');
      setTimeout(() => pip.setStatus('idle'), 1400);
      if (requestGeneration.current !== requestId) return { ok: false, error: 'This conversation changed.' };
      if (mode) setIncognitoMessages(withReply);
      else setNormalMessages(withReply);
      return { ok: true, reply };
    } catch (error) {
      if (error instanceof RunDetachedError) {
        // the connection dropped, but the research carries on on the server: the reply follows it from here
        pip.setStatus('idle');
        const withRun: ChatTurn[] = [...nextMessages, { role: 'assistant', content: '', run: error.run, sources: error.sources }];
        if (conversationId) saveConversation(conversationId, conversationTitle(withRun), withRun);
        if (requestGeneration.current === requestId) {
          if (mode) setIncognitoMessages(withRun);
          else setNormalMessages(withRun);
        }
        return { ok: false, error: 'The connection dropped while Jarvis was researching.' };
      }
      if (error instanceof ReplyStoppedError) {
        // you stopped it: keep what was already written (and thought), like any other reply
        pip.setStatus('idle');
        const { answer: partialAnswer, thinking: partialThinking, sources: partialSources } = error.partial;
        if (requestGeneration.current === requestId) {
          if (partialAnswer) {
            // only the pages the part that was written cites
            const cited = partialSources.filter((source) => partialAnswer.includes(`[${source.id}]`));
            const withPartial: ChatTurn[] = [
              ...nextMessages,
              {
                role: 'assistant',
                content: partialAnswer,
                ...(partialThinking ? { thinking: partialThinking, thoughtMs: Date.now() - startedAt } : {}),
                ...(cited.length ? { sources: cited } : {}),
              },
            ];
            if (conversationId) saveConversation(conversationId, conversationTitle(withPartial), withPartial);
            if (mode) setIncognitoMessages(withPartial);
            else setNormalMessages(withPartial);
          }
          setModelNotice(partialAnswer ? 'You stopped this reply.' : 'You stopped Jarvis before it answered.');
        }
        return { ok: false, error: 'Stopped.' };
      }
      const failure = error instanceof Error ? error.message : 'Jarvis could not send a reply. Try again.';
      pip.setStatus('idle');
      pip.error();
      if (requestGeneration.current === requestId) {
        setChatError(failure);
        setReplyError(failure);
      }
      return { ok: false, error: failure };
    } finally {
      if (requestGeneration.current === requestId) setIsSending(false);
      replyAbortRef.current = null;
      replyEndedAt.current = Date.now();
    }
  };

  const stopReply = () => {
    const run = liveReply?.run;
    if (run?.status === 'running') {
      // research runs on the server, which stops it; the reply then ends with what it found so far
      void stopResearchRun(run.id).catch(() => replyAbortRef.current?.abort());
      return;
    }
    replyAbortRef.current?.abort();
  };

  // A reply whose research was still running when the page closed or the connection dropped follows the run to its
  // end: its new steps, updates and finally its answer come from the server every few seconds and are saved with the chat.
  const latestMessages = useRef(normalMessages);
  useEffect(() => {
    latestMessages.current = normalMessages;
  }, [normalMessages]);
  const followedRun = !incognitoMode && !isSending ? normalMessages.findLast((turn) => turn.run?.status === 'running')?.run?.id ?? null : null;
  useEffect(() => {
    if (!followedRun || !activeConversationId) return;
    const conversationId = activeConversationId;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const follow = async () => {
      const current = latestMessages.current;
      const index = current.findLastIndex((turn) => turn.run?.id === followedRun);
      const turn = current[index];
      if (!turn) return;
      let next = turn;
      try {
        next = await catchUpRun(turn);
      } catch {
        // offline for now: try again in a moment
      }
      if (cancelled) return;
      if (next !== turn) {
        const updated = current.map((item, itemIndex) => (itemIndex === index ? next : item));
        latestMessages.current = updated;
        setNormalMessages(updated);
        saveConversation(conversationId, conversationTitle(updated), updated);
      }
      if (next.run?.status === 'running') timer = setTimeout(() => void follow(), 2500);
    };
    void follow();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeConversationId, followedRun, saveConversation]);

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
      appAlert('Microphone access needed', error.message, [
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
  const wide = width >= 1024;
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
      style={(state) => [
        styles.navigationItem, isHovered(state) && { backgroundColor: colors.accentSoft },
        active && { backgroundColor: colors.accentSoft },
        state.pressed && styles.pressed,
      ]}>
      <View style={styles.navigationIcon}>
        {icon(symbol, fallback, active ? colors.accentText : colors.icon, 19)}
      </View>
      <Text
        style={[
          styles.navigationLabel,
          { color: active ? colors.accentText : colors.primaryText, fontFamily: active ? FONT.semibold : FONT.medium },
        ]}>
        {item}
      </Text>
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
      style={(state) => [styles.toolMenuItem, isHovered(state) && { backgroundColor: colors.accentSoft }, state.pressed && !options.disabled && styles.pressed, options.disabled && styles.disabledToolMenuItem]}>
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
      <Surface
        dark={dark}
        accent={colors.accent}
        fallbackColor={colors.composer}
        style={[StyleSheet.absoluteFill, { borderRadius: 26 }]}>
        <View />
      </Surface>
      <View style={styles.attachmentMenuContents}>
      {toolMenuRow('Camera', 'camera', '◉', () => void chooseCamera())}
      {toolMenuRow('Photos', 'photo', '▧', () => void choosePhotos())}
      {toolMenuRow('Files', 'doc.text', '▤', () => void chooseFiles())}
      {toolMenuRow('Search the web', 'globe', '◎', () => void openWebSearch(), { detail: 'Opens Google with what you typed' })}
      </View>
    </View>
  ) : null;

  // the menu: a slide-in drawer on phones, always shown as a sidebar on wide (desktop / tablet landscape) windows
  const menuContent = (
    <>
            {/* Jarvis Chat / Jarvis Code: each chat remembers which side it belongs to */}
            <View style={styles.drawerHeader}>
              <WorkspaceSwitch value={workspace} onChange={changeWorkspace} />
            </View>

            <View style={styles.primaryNavigation}>
              {navRow('New chat', 'plus', '+')}
              {navRow('Search', 'magnifyingglass', '⌕', searchOpen || Boolean(chatQuery))}
              {navRow('Projects', 'folder', '▱', showProjects)}
              {navRow('Library', 'books.vertical', '▤')}
            </View>

            {searchOpen || chatQuery ? (
            <View style={[styles.chatSearch, { backgroundColor: colors.accentSoft, borderColor: colors.border }]}>
              {icon('magnifyingglass', '⌕', colors.tertiaryText, 16)}
              <TextInput
                ref={searchInputRef}
                value={chatQuery}
                onChangeText={(text) => {
                  setChatQuery(text);
                  setShowProjects(false);
                }}
                placeholder="Search chats"
                placeholderTextColor={colors.tertiaryText}
                accessibilityLabel="Search chats"
                returnKeyType="search"
                autoFocus
                style={[styles.chatSearchInput, { color: colors.primaryText }]}
              />
              {chatQuery ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} onPress={() => setChatQuery('')}>
                  {icon('xmark', '×', colors.tertiaryText, 14)}
                </Pressable>
              ) : null}
            </View>
            ) : null}

            {showProjects ? (
              <View style={[styles.recentChats, { borderTopColor: colors.border }]}>
                <View style={styles.recentHeader}>
                  <Text style={[styles.sectionHeading, styles.sectionHeadingPad, { color: colors.tertiaryText }]}>
                    {`Projects · ${projectStore.projects.length}`}
                  </Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="New project" hitSlop={8} onPress={() => openProjectEditor()}>
                    <Text style={[styles.sectionLink, { color: colors.accentText }]}>New project</Text>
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
                      const chatCount = workspaceConversations.filter((conversation) => conversation.projectId === project.id).length;
                      return (
                        <View key={project.id} style={[styles.projectRow, isActive && { backgroundColor: colors.accentSoft }]}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Open project ${project.name}`}
                            accessibilityState={{ selected: isActive }}
                            onPress={() => enterProject(project.id)}
                            style={(state) => [styles.projectRowMain, isHovered(state) && { backgroundColor: colors.accentSoft }, state.pressed && styles.pressed]}>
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: !recentsCollapsed || Boolean(searchQuery) }}
                  disabled={Boolean(searchQuery)}
                  onPress={() => setRecentsCollapsed((collapsed) => !collapsed)}
                  style={(state) => [styles.sectionToggle, state.pressed && styles.pressed]}>
                  <Text style={[styles.sectionHeading, { color: colors.tertiaryText }]}>
                    {searchQuery
                      ? `Results · ${searchedConversations.length}`
                      : showAllChats
                        ? `${activeProject ? 'Project chats' : 'All chats'} · ${visibleConversations.length}`
                        : activeProject ? 'In this project' : 'Recents'}
                  </Text>
                  {searchQuery ? null : icon(recentsCollapsed ? 'chevron.right' : 'chevron.down', recentsCollapsed ? '›' : '⌄', colors.tertiaryText, 13)}
                </Pressable>
                {!searchQuery && !recentsCollapsed && (showAllChats || visibleConversations.length > 8) ? (
                  <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setShowAllChats((all) => !all)}>
                    <Text style={[styles.sectionLink, { color: colors.accentText }]}>{showAllChats ? 'Show less' : 'See all'}</Text>
                  </Pressable>
                ) : null}
              </View>
                {recentsCollapsed && !searchQuery ? null : searchedConversations.length === 0 ? (
                  <View style={styles.emptyHistory}>
                    <View style={[styles.emptyIcon, { backgroundColor: colors.background }]}>
                      {icon(searchQuery ? 'magnifyingglass' : 'bubble.left', '◌', colors.tertiaryText, 18)}
                    </View>
                    <Text style={[styles.emptyTitle, { color: colors.primaryText }]}>
                      {searchQuery ? 'No chats match' : 'No conversations yet'}
                    </Text>
                    <Text style={[styles.emptyDescription, { color: colors.secondaryText }]}>
                      {searchQuery ? 'Try another word from the chat\u2019s title.' : 'Your recent chats will appear here.'}
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    style={styles.conversationScroll}
                    contentContainerStyle={styles.recentConversationList}
                    showsVerticalScrollIndicator={showAllChats || Boolean(searchQuery)}>
                    {groupByDate(showAllChats || searchQuery ? searchedConversations : searchedConversations.slice(0, 8)).map((group) => (
                    <View key={group.label} style={styles.historyGroup}>
                    <Text style={[styles.historyGroupLabel, { color: colors.tertiaryText }]}>{group.label}</Text>
                    {group.items.map((conversation) => {
                      const isActive = !incognitoMode && conversation.id === activeConversationId;
                      // the "⋯" button shows on the open chat, and on desktop on the chat you point at
                      const showMore = isActive || hoveredChat === conversation.id;
                      const openActions = () =>
                        setChatActions({ id: conversation.id, title: conversation.title, projectId: conversation.projectId ?? null });
                      return (
                        <View
                          key={conversation.id}
                          onPointerEnter={() => setHoveredChat(conversation.id)}
                          onPointerLeave={() => setHoveredChat((current) => (current === conversation.id ? null : current))}
                          style={[styles.chatRow, (isActive || hoveredChat === conversation.id) && { backgroundColor: colors.accentSoft }]}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Open conversation ${conversation.title}`}
                          accessibilityHint="Press and hold for more actions"
                          accessibilityState={{ selected: isActive }}
                          onPress={() => openConversation(conversation)}
                          onLongPress={openActions}
                          style={(state) => [styles.recentConversationItem, styles.chatRowMain, state.pressed && styles.pressed]}>
                          <Text
                            numberOfLines={1}
                            style={[styles.recentConversationTitle, { color: isActive ? colors.accentText : colors.primaryText }]}>
                            {conversation.title}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`More actions for ${conversation.title}`}
                          hitSlop={6}
                          disabled={!showMore}
                          onPress={openActions}
                          style={(state) => [
                            styles.chatDeleteButton,
                            !showMore && styles.hiddenActions,
                            isHovered(state) && { backgroundColor: colors.background },
                            state.pressed && styles.pressed,
                          ]}>
                          {icon('ellipsis', '⋯', colors.secondaryText, 16)}
                        </Pressable>
                        </View>
                      );
                    })}
                    </View>
                    ))}
                  </ScrollView>
                )}
            </View>
            )}

            {/* your photo and name; opens Settings, usage left and Log out */}
            <View style={[styles.drawerUtilities, { borderTopColor: colors.border }]}>
              <AccountMenu onNavigate={() => setDrawerOpen(false)} />
            </View>
    </>
  );

  // on desktop an empty chat puts the message box right under Pip; it moves to the bottom once you send
  const centerComposer = wide && !hasConversation;
  const composerBox = (
          <View ref={composerAnchorRef} onLayout={measureAttachmentMenu} style={[styles.composerAnchor, wide && styles.wideColumn]}>
            <Surface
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
                          hitSlop={12}
                          onPress={() => removePendingAttachment(index)}
                          style={({ pressed }) => [
                            styles.removeAttachmentButton,
                            { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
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
                    {isPreparingAttachment ? <LoadingDots color={colors.accent} /> : icon('plus', '+', colors.secondaryText, 22)}
                  </Pressable>
                  {voiceInput.isRecording ? (
                    <View style={styles.recordingWave} accessibilityLabel="Listening">
                      <DotWave
                        level={normalizeMicLevel(voiceInput.metering)}
                        mode="listen"
                        color={colors.primaryText}
                        columns={14}
                        rows={3}
                        dot={4.5}
                        gap={3}
                      />
                      <Text style={[styles.recordingTime, { color: colors.secondaryText }]}>
                        {formatRecordingDuration(voiceInput.durationMillis)}
                      </Text>
                    </View>
                  ) : (
                    <TextInput
                      ref={inputRef}
                      value={message}
                      onChangeText={(text) => {
                        setMessage(text);
                        pip.typed(text.length);
                      }}
                      onFocus={() => setComposerFocused(true)}
                      onBlur={() => setComposerFocused(false)}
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
                                : workspace === 'code'
                                  ? codeActive && codeFolder
                                    ? codeMode === 'plan'
                                      ? `Ask Jarvis to plan a change in ${codeFolder.name}`
                                      : `Describe what to change in ${codeFolder.name}`
                                    : 'Ask Jarvis Code'
                                  : 'Message Jarvis'
                      }
                      placeholderTextColor={colors.tertiaryText}
                      multiline
                      // a web textarea is two rows tall unless told otherwise, which pushed the text above the buttons
                      numberOfLines={Platform.OS === 'web' ? 1 : undefined}
                      maxLength={4000}
                      returnKeyType="send"
                      blurOnSubmit
                      onSubmitEditing={() => void sendMessage()}
                    onKeyPress={(event) => {
                      const key = event.nativeEvent as { key: string; shiftKey?: boolean };
                      // Shift+Tab switches Jarvis Code's permission mode while a folder is open
                      if (Platform.OS === 'web' && key.key === 'Tab' && key.shiftKey && codeActive && codeFolder) {
                        event.preventDefault();
                        const index = CODE_MODES.findIndex((option) => option.id === codeModeRef.current);
                        const next = CODE_MODES[(index + 1) % CODE_MODES.length]!.id;
                        setCodeMode(next);
                        setModelNotice(`${codeModeInfo(next).label}: ${codeModeInfo(next).detail}`);
                        return;
                      }
                      // Enter sends (Shift+Enter: a new line), or, if chosen in Settings, Cmd/Ctrl+Enter sends
                      const withModifier = (key as { metaKey?: boolean; ctrlKey?: boolean }).metaKey || (key as { ctrlKey?: boolean }).ctrlKey;
                      if (Platform.OS === 'web' && key.key === 'Enter' && !key.shiftKey && (preferences.sendWith === 'enter' || withModifier)) {
                        event.preventDefault();
                        void sendMessage();
                      }
                    }}
                      accessibilityLabel={incognitoMode ? 'Temporary chat' : 'Ask Jarvis'}
                      style={[styles.messageInput, { color: colors.primaryText }]}
                    />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={voiceInput.isRecording ? 'Stop dictation' : 'Dictate a message'}
                    accessibilityState={{ disabled: isTranscribing || (!isOnline && !voiceInput.isRecording) }}
                    disabled={isTranscribing || (!isOnline && !voiceInput.isRecording)}
                    onPress={() => void toggleVoiceInput()}
                    style={({ pressed }) => [
                      styles.composerToolButton,
                      voiceInput.isRecording && { backgroundColor: colors.errorFill },
                      pressed && styles.pressed,
                    ]}>
                    {isTranscribing
                      ? <LoadingDots color={colors.accent} />
                      : voiceInput.isRecording
                        ? icon('stop.fill', '■', colors.error, 18)
                        : icon('mic', '⌁', colors.secondaryText, 20)}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    // while Jarvis thinks or writes, this is the Stop button
                    accessibilityLabel={isSending ? 'Stop reply' : message.trim() || pendingAttachments.length > 0 ? 'Send message' : 'Start voice mode'}
                    accessibilityState={{ disabled: !isSending && (!isOnline || voiceInput.isRecording || isTranscribing) }}
                    disabled={!isSending && (!isOnline || voiceInput.isRecording || isTranscribing)}
                    onPress={() =>
                      isSending
                        ? stopReply()
                        : message.trim() || pendingAttachments.length > 0
                          ? void sendMessage()
                          : Date.now() - replyEndedAt.current > 800 && openVoiceMode()
                    }
                    style={({ pressed }) => [
                      styles.sendButton,
                      { backgroundColor: isOnline || isSending ? colors.accent : colors.sendDisabled },
                      pressed && styles.pressed,
                      !isSending && (!isOnline || voiceInput.isRecording || isTranscribing) && styles.disabledButton,
                    ]}>
                    {isSending
                      ? icon('stop.fill', '■', colors.buttonText, 16)
                      : message.trim() || pendingAttachments.length > 0
                      ? icon('arrow.up', '↑', isOnline ? colors.buttonText : colors.sendDisabledIcon, 20)
                      : icon('waveform', '▮', isOnline ? colors.buttonText : colors.sendDisabledIcon, 21)}
                  </Pressable>
                </View>
              </View>
            </Surface>
            {/* project, model and Auto/Manual, under the message box */}
            <ComposerOptions
              projects={projectStore.projects}
              projectId={activeProjectId}
              showProject={!incognitoMode && !hasConversation}
              // a new chat can change project without losing what you've typed
              onPickProject={setActiveProjectId}
              onNewProject={() => openProjectEditor()}
              code={
                codeActive
                  ? {
                      folder: codeFolder,
                      mode: codeMode,
                      busy: isSending,
                      onPickFolder: () => void pickCodeFolder(),
                      onCloseFolder: closeFolder,
                      onMode: setCodeMode,
                    }
                  : undefined
              }
            />
          </View>
  );

  // ---- Jarvis Code's session panel and status
  // the sheet shows on phones too (no folder there), for the changes saved with a Code chat
  const codeSideAvailable = workspace === 'code' && (codeActive || activeMessages.some((turn) => turn.work));
  const codeSideProps = {
    folder: codeActive ? codeFolder : null,
    canOpen: codeActive,
    works: activeMessages.map((turn) => turn.work).concat(codeLive ? [codeLive.work] : []),
    busy: isSending,
    editing: codeEditing,
    onEdit: setCodeEditing,
    onPickFolder: () => void pickCodeFolder(),
    onCloseFolder: closeFolder,
  };
  const lastCodeWork = activeMessages.findLast((turn) => turn.role === 'assistant')?.work;
  const codeStatus: CodeStatus | null =
    workspace !== 'code'
      ? null
      : isSending && codeLive
        ? codeLive.work.items.some((item) => item.kind === 'change' && item.state === 'asking')
          ? 'needs'
          : 'running'
        : lastCodeWork?.status === 'failed'
          ? 'error'
          : lastCodeWork || (codeActive && codeFolder)
            ? 'idle'
            : null;

  return (
    <View
      style={[
        styles.screen,
        wide && styles.wideScreen,
        { backgroundColor: colors.background, experimental_backgroundImage: colors.glow },
      ]}>
      {/* dot-grid paper behind the chat (the sidebar covers it with its own colour) */}
      <DotGrid />
      <Head>
        <title>{incognitoMode ? 'Temporary chat · JarvisAI' : activeProject ? `${activeProject.name} · JarvisAI` : 'JarvisAI'}</title>
      </Head>
      {wide ? (
        <View
          accessibilityRole="menu"
          style={[
            styles.sidebar,
            {
              backgroundColor: colors.sidebar,
              borderColor: colors.border,
              paddingTop: insets.top + 18,
              paddingBottom: Math.max(insets.bottom, 12) + 16,
            },
            glassSurface(glass, colors.sidebar, dark, 'strong'),
          ]}>
          <GlassBackdrop mode={glass} dark={dark} />
          {menuContent}
        </View>
      ) : null}
      <KeyboardAvoidingView
        style={styles.screen}
        // "padding" on both platforms: Android apps are edge-to-edge, so only padding lifts the composer
        behavior="padding"
        keyboardVerticalOffset={0}>
        <View style={[styles.headerSafeArea, { paddingTop: insets.top }]}>
          <View style={styles.header}>
            {wide ? null : (
            <Surface
              dark={dark}
              accent={colors.accent}
              fallbackColor={colors.surface}
              style={styles.headerButtonSurface}
              interactive>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open navigation"
                hitSlop={8}
                onPress={() => {
                  Keyboard.dismiss();
                  setAttachmentMenuOpen(false);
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
            </Surface>
            )}
            {/* the Chat / Code switch lives at the top of the sidebar (the drawer on phones) */}
            <View style={wide ? styles.headerTitleBlockWide : styles.headerTitleBlock}>
              <Text numberOfLines={1} style={[wide ? styles.headerTitleWide : styles.headerTitle, { color: colors.primaryText }]}>
                {incognitoMode
                  ? 'Temporary chat'
                  : (hasConversation && chatHistory.conversations.find((item) => item.id === activeConversationId)?.title) ||
                    (activeProject ? activeProject.name : wide ? 'New chat' : workspace === 'code' ? 'Jarvis Code' : 'Jarvis')}
              </Text>
              {!wide && codeStatus && codeStatus !== 'idle' ? (
                <Text numberOfLines={1} style={[styles.headerStatusLine, { color: codeStatus === 'needs' ? colors.warning : codeStatus === 'error' ? colors.error : colors.tertiaryText }]}>
                  {codeStatus === 'needs' ? 'Needs you' : codeStatus === 'running' ? 'Running' : 'Error'}
                </Text>
              ) : null}
            </View>
            {wide && hasConversation && activeConversationId && !incognitoMode
              ? (() => {
                  const current = chatHistory.conversations.find((item) => item.id === activeConversationId);
                  return current ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Chat actions"
                      hitSlop={6}
                      onPress={() => setChatActions({ id: current.id, title: current.title, projectId: current.projectId ?? null })}
                      style={(state) => [styles.headerMoreButton, isHovered(state) && { backgroundColor: colors.accentSoft }, state.pressed && styles.pressed]}>
                      {icon('ellipsis', '⋯', colors.secondaryText, 18)}
                    </Pressable>
                  ) : null;
                })()
              : null}
            {wide && codeStatus ? <CodeStatusPill status={codeStatus} /> : null}
            <View style={styles.headerActions}>
            {codeSideAvailable ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={wide ? 'Session panel' : 'Session info'}
                accessibilityHint={wide ? 'Shows or hides the folder, its files and the changes' : 'Shows the folder, its files and the changes'}
                accessibilityState={{ expanded: width >= 1024 ? panelShown : sideOpen }}
                hitSlop={8}
                onPress={wide ? toggleSide : () => showSide(sideTab)}
                style={(state) => [
                  styles.headerButton,
                  isHovered(state) && { backgroundColor: colors.accentSoft },
                  width >= 1024 && panelShown && { backgroundColor: colors.accentSoft },
                  state.pressed && styles.pressed,
                ]}>
                {wide ? icon('sidebar.right', '▥', colors.icon, 19) : icon('info.circle', 'ⓘ', colors.icon, 20)}
              </Pressable>
            ) : null}
            <Surface
              dark={dark}
              accent={colors.accent}
              fallbackColor={incognitoMode ? colors.primaryText : colors.surface}
              tintColor={incognitoMode ? colors.primaryText : undefined}
              style={styles.headerButtonSurface}
              interactive>
              <Pressable
              accessibilityRole="button"
                accessibilityLabel={incognitoMode ? 'Turn off incognito mode' : 'Turn on incognito mode'}
                accessibilityState={{ selected: incognitoMode }}
              hitSlop={8}
                onPress={toggleIncognito}
                style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
                {icon('eyeglasses', '◉', incognitoMode ? colors.buttonText : colors.icon, 20)}
              </Pressable>
            </Surface>
            {wide ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New chat"
                onPress={() => chooseNavigation('New chat')}
                style={(state) => [
                  styles.headerButton,
                  isHovered(state) && { backgroundColor: colors.accentSoft },
                  state.pressed && styles.pressed,
                ]}>
                {icon('square.and.pencil', '✎', colors.icon, 19)}
              </Pressable>
            ) : null}
            </View>
          </View>
          {activeProject ? (
            <View style={styles.projectBannerRow}>
              <Surface
                dark={dark}
                accent={colors.accent}
                fallbackColor={colors.surface}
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
              </Surface>
            </View>
          ) : null}
        </View>

        {hasConversation ? (
          // only the messages near the screen are drawn, so long chats stay light
          <FlatList
            ref={messageListRef}
            data={activeMessages}
            keyExtractor={(_, index) => `${incognitoMode ? 'incognito' : 'regular'}-${index}`}
            extraData={[copiedReplyKey, hoveredReply, canHover, wide, dark, savedReplies, activeConversationId, pinnedIndex]}
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            windowSize={11}
            style={styles.contentScroll}
            onLayout={(event) => setListHeight(event.nativeEvent.layout.height)}
            contentContainerStyle={[
              styles.contentContainer,
              styles.chatContentContainer,
              styles.messageList,
              wide && styles.wideMessageList,
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onScrollToIndexFailed={() => messageListRef.current?.scrollToEnd({ animated: false })}
            onContentSizeChange={() => {
              if (jumpToLatest.current) messageListRef.current?.scrollToEnd({ animated: false });
              keepPinnedMessageOnTop();
            }}
            ListFooterComponent={
              <>
                <View onLayout={(event) => pinnedIndex !== null && measurePinned('live', event.nativeEvent.layout.height)}>
                {isSending && codeLive ? (
                  // a Jarvis Code task working in your folder: each step as it happens, then Jarvis's reply
                  <View style={wide && styles.wideColumn}>
                    <CodeWorkView work={codeLive.work} dark={dark} live onAnswer={answerChange} onAlwaysAllow={alwaysAllow} />
                    {codeLive.reply ? (
                      <AssistantMarkdown content={codeLive.reply} dark={dark} textColor={colors.primaryText} accent={colors.accent} border={colors.border} />
                    ) : null}
                  </View>
                ) : null}
                {isSending && !codeLive && liveReply?.run ? (
                  <View style={wide && styles.wideColumn}>
                    <PlanCard run={liveReply.run} sources={liveReply.sources} dark={dark} reduceMotion={reduceMotion} />
                  </View>
                ) : null}
                {codeLive ? null : isSending && liveReply?.answer ? (
                  // same as a finished reply: the card on phones, borderless on desktop (the plain style comes last so it wins)
                  <View style={[styles.assistantReplyBubble, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }, !wide && glassSurface(glass, colors.surfaceElevated, dark, 'strong'), wide && styles.assistantReplyPlain]}>
                    {!wide ? <GlassBackdrop mode={glass} dark={dark} /> : null}
                    <AssistantMarkdown content={liveReply.answer} sources={liveReply.sources} dark={dark} textColor={colors.primaryText} accent={colors.accent} border={colors.border} />
                  </View>
                ) : isSending && !liveReply?.run ? (
                  <ThinkingIndicator reduceMotion={reduceMotion} modelLabel={liveModelLabel} thinking={liveReply?.thinking} activity={liveReply?.activity} />
                ) : isSending && liveReply?.run?.steps.every((step) => step.status !== 'queued' && step.status !== 'active') ? (
                  // every step is done: the answer is being written from what they found
                  <ThinkingIndicator reduceMotion={reduceMotion} modelLabel={liveModelLabel} activity="Writing the answer" />
                ) : null}
                {chatError ? <Text accessibilityRole="alert" style={[styles.chatError, { color: colors.error }]}>{chatError}</Text> : null}
                {chatError && chatError === replyError && !isSending && activeMessages.at(-1)?.role === 'user' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Retry: ask Jarvis again"
                    onPress={() => void sendMessage(undefined, true)}
                    style={(state) => [styles.retryButton, { borderColor: colors.border, backgroundColor: isHovered(state) ? colors.accentSoft : colors.surfaceElevated }, state.pressed && styles.pressed]}>
                    <Text style={[styles.retryLabel, { color: colors.primaryText }]}>Retry</Text>
                  </Pressable>
                ) : null}
                {modelNotice && !isSending ? <Text style={[styles.chatError, { color: colors.secondaryText }]}>{modelNotice}</Text> : null}
                </View>
                {pinSpace > 0 ? <View style={{ height: pinSpace }} /> : null}
              </>
            }
            renderItem={({ item: turn, index }) => {
                const messageKey = `${incognitoMode ? 'incognito' : 'regular'}-${index}`;
                if (turn.role === 'assistant') {
                  const replyKey = `${messageKey}-${turn.content}`;
                  const copied = copiedReplyKey === replyKey;
                  const answerCopied = copiedReplyKey === `${replyKey}-answer`;
                  return (
                    <View
                      key={messageKey}
                      onLayout={index === (pinnedIndex ?? -2) + 1 ? (event) => measurePinned('reply', event.nativeEvent.layout.height) : undefined}
                      onPointerEnter={() => setHoveredReply(index)}
                      onPointerLeave={() => setHoveredReply((current) => (current === index ? null : current))}
                      style={[styles.messageRow, styles.assistantMessageRow]}>
                      <View style={[styles.assistantMessageGroup, wide && styles.wideColumn]}>
                        {turn.thinking ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ expanded: expandedThoughts.has(index) }}
                            accessibilityLabel={`${thoughtLabel(turn.thoughtMs)}. ${expandedThoughts.has(index) ? 'Hide' : 'Show'} what Jarvis was thinking`}
                            onPress={() =>
                              setExpandedThoughts((current) => {
                                const next = new Set(current);
                                if (next.has(index)) next.delete(index);
                                else next.add(index);
                                return next;
                              })
                            }
                            style={(state) => [styles.thoughtToggle, isHovered(state) && { backgroundColor: colors.accentSoft }, state.pressed && styles.pressed]}>
                            <Text style={[styles.thoughtLabel, { color: colors.secondaryText }]}>{thoughtLabel(turn.thoughtMs)}</Text>
                            {icon(expandedThoughts.has(index) ? 'chevron.down' : 'chevron.right', '›', colors.secondaryText, 12)}
                          </Pressable>
                        ) : null}
                        {turn.thinking && expandedThoughts.has(index) ? (
                          <Text selectable style={[styles.thoughtText, { color: colors.secondaryText, backgroundColor: colors.accentSoft }]}>
                            {turn.thinking}
                          </Text>
                        ) : null}
                        {turn.run ? <PlanCard run={turn.run} sources={turn.sources} dark={dark} reduceMotion={reduceMotion} /> : null}
                        {turn.work ? (
                          <CodeWorkView
                            work={turn.work}
                            dark={dark}
                            live={false}
                            onAnswer={answerChange}
                            onAlwaysAllow={alwaysAllow}
                          />
                        ) : null}
                        {turn.content ? (
                        <View
                          style={[
                            styles.assistantReplyBubble,
                            {
                              backgroundColor: colors.surfaceElevated,
                              borderColor: colors.border,
                            },
                            !wide && glassSurface(glass, colors.surfaceElevated, dark, 'strong'),
                            // on desktop replies sit on the page; only your messages get a bubble
                            wide && styles.assistantReplyPlain,
                          ]}>
                          {!wide ? <GlassBackdrop mode={glass} dark={dark} /> : null}
                          {turn.run ? (
                            // a research answer sits apart from its steps, so its box gets a Copy of its own, in the corner
                            <View style={[styles.answerBoxActions, wide && styles.answerBoxActionsPlain]}>
                              <ReplyActionButton
                                label={answerCopied ? 'Copied' : 'Copy the answer'}
                                tipSide="left"
                                onPress={() => void copyReply(`${replyKey}-answer`, turn.content)}>
                                <ReplyIcon name={answerCopied ? 'check' : 'copy'} color={answerCopied ? colors.primaryText : colors.secondaryText} />
                              </ReplyActionButton>
                            </View>
                          ) : null}
                          <AssistantMarkdown
                            content={turn.content}
                            sources={turn.sources}
                            dark={dark}
                            textColor={colors.primaryText}
                            accent={colors.accent}
                            border={colors.border}
                          />
                        </View>
                        ) : turn.run?.status === 'running' ? (
                          // research that carried on while the app was away: it updates here until it's done
                          <View style={styles.runAway}>
                            <Text style={[styles.runAwayText, { color: colors.secondaryText }]}>Jarvis is still researching this. The answer appears here when it&apos;s done.</Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="Stop this research"
                              onPress={() => void stopResearchRun(turn.run!.id).catch(() => setChatError('Jarvis couldn\u2019t stop the research. Try again.'))}
                              style={(state) => [styles.retryButton, { borderColor: colors.border, backgroundColor: isHovered(state) ? colors.accentSoft : colors.surfaceElevated }, state.pressed && styles.pressed]}>
                              <Text style={[styles.retryLabel, { color: colors.primaryText }]}>Stop</Text>
                            </Pressable>
                          </View>
                        ) : null}
                        {turn.work ? (
                          <CodeWorkSummary
                            work={turn.work}
                            compact={!wide}
                            canUndo={undoable(madeChanges(turn.work)).length > 0}
                            onUndo={() => undoReply(index)}
                            onKeep={() => {
                              keepChanges(madeChanges(turn.work!));
                              setKeptCount((count) => count + 1);
                            }}
                            onOpenFile={codeActive && codeFolder ? (path) => showSide('files', path) : undefined}
                            onViewChanges={() => showSide('changes')}
                            // a plan can be carried out from the latest reply, while its folder is open
                            onPlanChoice={index === activeMessages.length - 1 && !isSending && codeActive && codeFolder ? carryOutPlan : undefined}
                          />
                        ) : null}
                        {turn.content && turn.sources?.length ? <SourcesButton sources={turn.sources} onPress={() => setSourcesShown(turn.sources ?? null)} /> : null}
                        {turn.content ? (
                        <View
                          style={[
                            styles.assistantReplyActions,
                            // with a mouse on desktop the actions show when you point at a reply (always on the latest one);
                            // on touch screens they always show
                            wide && canHover && hoveredReply !== index && index !== lastReplyIndex && styles.hiddenActions,
                          ]}>
                          {/* a research reply's Copy takes its step updates too; the answer box has its own Copy for the answer alone */}
                          <ReplyActionButton
                            label={copied ? 'Copied' : 'Copy'}
                            onPress={() => void copyReply(replyKey, turn.run?.updates.length ? researchReplyText(turn.run, turn.content) : turn.content)}>
                            <ReplyIcon name={copied ? 'check' : 'copy'} color={copied ? colors.primaryText : colors.secondaryText} />
                          </ReplyActionButton>
                          {!incognitoMode && activeConversationId ? (() => {
                            const saved = savedReplies.isSaved(replySourceKey(activeConversationId, index));
                            return (
                              <ReplyActionButton
                                label={saved ? 'Remove from Library' : 'Save to Library'}
                                selected={saved}
                                onPress={() => toggleSavedReply(index, turn.content)}>
                                <ReplyIcon name={saved ? 'bookmarkFilled' : 'bookmark'} color={saved ? colors.primaryText : colors.secondaryText} />
                              </ReplyActionButton>
                            );
                          })() : null}
                          <ReplyActionButton label="Share" onPress={() => void shareReply(turn.content)}>
                            <ReplyIcon name="share" color={colors.secondaryText} />
                          </ReplyActionButton>
                          <ReplyActionButton label="Branch into a new chat" onPress={() => branchFromReply(index)}>
                            <ReplyIcon name="branch" color={colors.secondaryText} />
                          </ReplyActionButton>
                          <ReplyActionButton label="Search the web" onPress={() => void searchWebForReply(turn.content)}>
                            <ReplyIcon name="globe" color={colors.secondaryText} />
                          </ReplyActionButton>
                        </View>
                        ) : null}
                      </View>
                    </View>
                  );
                }

                return (
                  <View
                    key={messageKey}
                    onLayout={index === pinnedIndex ? (event) => measurePinned('user', event.nativeEvent.layout.height) : undefined}
                    style={[styles.messageRow, styles.userMessageRow]}>
                    <View
                      style={[
                        styles.messageBubble,
                        styles.userMessageBubble,
                        {
                          backgroundColor: colors.accentSoft,
                          borderColor: colors.border,
                        },
                        glassSurface(glass, colors.accentSoft, dark, 'strong'),
                      ]}>
                      <GlassBackdrop mode={glass} dark={dark} />
                      {turn.attachments?.length ? (
                        <View style={styles.userAttachmentList}>
                          {turn.attachments.map((attachment, attachmentIndex) =>
                            attachment.kind === 'image' && attachment.uri ? (
                              <Image
                                key={`${messageKey}-attachment-${attachmentIndex}`}
                                source={{ uri: attachment.uri }}
                                contentFit="cover"
                                style={styles.userImageAttachment}
                                accessibilityLabel={`Attached image ${attachment.name}`}
                              />
                            ) : (
                              // files, and photos from synced chats (history keeps a photo's name, not the photo)
                              <View key={`${messageKey}-attachment-${attachmentIndex}`} style={[styles.userFileAttachment, { backgroundColor: colors.border }]}>
                                {attachment.kind === 'image' ? icon('photo', '▣', colors.accentText, 17) : icon('doc.text', '▤', colors.accentText, 17)}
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
            }}
          />
        ) : (
          <ScrollView
            style={styles.contentScroll}
            contentContainerStyle={[styles.contentContainer, styles.homeContentContainer]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={styles.heroArea}>
              <PipPeekCard
                pip={pip}
                width={Math.min(width - 32, 520)}
                cardStyle={styles.heroCard}
>
                <Text style={[styles.heroCaption, { color: colors.secondaryText }]}>
                  {incognitoMode ? 'Temporary chat' : !isOnline ? 'Offline' : workspace === 'code' ? 'Jarvis Code' : 'Jarvis'}
                </Text>
                <Text accessibilityRole="header" style={[styles.heroTitle, { color: colors.primaryText }]}>
                  {incognitoMode
                    ? 'Jarvis isn\u2019t looking'
                    : !isOnline
                      ? 'Jarvis is offline'
                      : workspace === 'code'
                        ? 'What are we building?'
                        : greeting(dayPart, firstName)}
                </Text>
                {incognitoMode ? (
                  <Text style={[styles.heroText, { color: colors.secondaryText }]}>
                    This chat isn’t saved and disappears when you leave it. Messages are still sent to the AI for
                    replies.
                  </Text>
                ) : !isOnline ? (
                  <>
                    <Text style={[styles.heroText, { color: colors.secondaryText }]}>
                      Reconnect to the internet to chat. Your saved chats are still in the menu.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Reload Jarvis"
                      onPress={reloadJarvis}
                      style={(state) => [styles.reloadButton, { borderColor: colors.border }, isHovered(state) && { backgroundColor: colors.accentSoft }, state.pressed && styles.pressed]}>
                      {icon('wifi.slash', '⚠', colors.primaryText, 16)}
                      <Text style={[styles.reloadButtonText, { color: colors.primaryText }]}>Try again</Text>
                    </Pressable>
                  </>
                ) : workspace === 'code' ? (
                  <>
                    <Text style={[styles.heroText, { color: colors.secondaryText }]}>
                      Paste your code or error, or describe what to build.
                    </Text>
                    <CodeFolderNote folderName={codeActive ? (codeFolder?.name ?? null) : undefined} onPickFolder={() => void pickCodeFolder()} />
                  </>
                ) : null}
              </PipPeekCard>
              {centerComposer ? <View style={styles.centeredComposer}>{composerBox}</View> : null}
            </View>
          </ScrollView>
        )}

        <View
          style={[
            styles.composerArea,
            {
              paddingBottom: Math.max(insets.bottom, 12) + 8,
              backgroundColor: colors.background,
            },
          ]}>
          {workspace === 'code' && hydrated && !folderSupported && !isDesktopApp() && activeMessages.some((turn) => turn.work) ? (
            // this device can't open a project folder, so the chat stays readable but the work continues elsewhere
            <Text style={[styles.codeElsewhereNote, wide && styles.wideColumn, { color: colors.secondaryText, borderColor: colors.border }]}>
              Open this chat in Chrome or Edge on a computer, the desktop app or the terminal to keep coding.
            </Text>
          ) : null}
          {centerComposer ? null : composerBox}
          {chatError && !hasConversation ? <Text accessibilityRole="alert" style={[styles.chatError, { color: colors.error }]}>{chatError}</Text> : null}
          <Text style={[styles.disclaimer, { color: colors.tertiaryText }]}>
            Jarvis is AI and can make mistakes. Verify responses.
          </Text>
        </View>
      </KeyboardAvoidingView>
      {codeSideAvailable && wide && panelShown ? (
        // Jarvis Code's session panel, a third column beside the chat (like the sidebar, it never covers the chat):
        // the folder, its files to edit yourself, and what changed. The panel button in the header hides it.
        <CodePanel {...codeSideProps} narrow={width < 1280} onClose={() => setPanelShown(false)} />
      ) : null}
      {codeSideAvailable && !wide ? (
        <SessionInfoSheet {...codeSideProps} visible={sideOpen} tab={sideTab} onTab={setSideTab} onClose={() => setSideOpen(false)} />
      ) : null}

      {attachmentMenuOpen ? (
        <View style={[StyleSheet.absoluteFill, styles.attachmentOverlay]} pointerEvents="box-none">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close attachments menu"
            onPress={() => {
              setAttachmentMenuOpen(false);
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

      <ChatActionsSheet
        key={chatActions?.id ?? 'none'}
        chat={chatActions}
        projects={projectStore.projects}
        onClose={() => setChatActions(null)}
        onRename={(title) => {
          if (!chatActions) return;
          if (incognitoMode) {
            setTemporaryConversations((current) => current.map((item) => (item.id === chatActions.id ? { ...item, title } : item)));
            return;
          }
          chatHistory.updateConversation(chatActions.id, { title });
        }}
        onMove={(projectId) => {
          if (chatActions && !incognitoMode) chatHistory.updateConversation(chatActions.id, { projectId });
        }}
        onDelete={() => {
          // from the whole list: the open chat may not be in the one shown (another project or side)
          const conversation = (incognitoMode ? temporaryConversations : chatHistory.conversations).find((item) => item.id === chatActions?.id);
          if (conversation) confirmDeleteConversation(conversation);
        }}
      />

      <SourcesSheet sources={sourcesShown ?? []} visible={sourcesShown !== null} wide={wide} onClose={() => setSourcesShown(null)} />

      {voiceModeOpen ? (
        <VoiceModeOverlay
          reduceMotion={reduceMotion}
          temporary={incognitoMode}
          onSubmit={(text) => sendMessage(text)}
          toSpeech={markdownToPlainText}
          onClose={() => setVoiceModeOpen(false)}
          renderIcon={voiceModeIcon}
        />
      ) : null}

      {drawerOpen && !wide ? (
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
                backgroundColor: colors.sidebar,
                borderColor: colors.border,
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
              glassSurface(glass, colors.sidebar, dark, 'strong'),
            ]}>
            <GlassBackdrop mode={glass} dark={dark} />
            {menuContent}
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerSafeArea: { width: '100%' },
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16 },
  headerButtonSurface: { width: 44, height: 44, borderRadius: 22 },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentScroll: { flex: 1 },
  contentContainer: { flexGrow: 1, justifyContent: 'flex-start', paddingHorizontal: 16, paddingTop: 0, paddingBottom: 20 },
  homeContentContainer: { justifyContent: 'center', paddingBottom: 12 },
  chatContentContainer: { justifyContent: 'flex-start', paddingHorizontal: 18, paddingTop: 14 },
  messageList: { width: '100%', maxWidth: 716, alignSelf: 'center', gap: 16 },
  wideMessageList: { maxWidth: 796 },
  messageRow: { width: '100%', flexDirection: 'row' },
  userMessageRow: { justifyContent: 'flex-end' },
  assistantMessageRow: { justifyContent: 'flex-start' },
  assistantMessageGroup: { width: '100%', maxWidth: 680, alignItems: 'flex-start', gap: 3 },
  assistantReplyBubble: { width: '94%', alignSelf: 'flex-start', borderRadius: 26, borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden', paddingHorizontal: 18, paddingVertical: 15 },
  // 44 × 36 buttons plus 4 pt of tap area above and below: 44 × 44 targets that don't overlap
  assistantReplyActions: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 0, marginLeft: -2, zIndex: 2 },
  assistantActionButton: { width: 44, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  // a research answer's own Copy: its circle 8 points in from the box's top-right corner (the box pads 15 and 18), and
  // the answer starting just under it
  answerBoxActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: -9, marginRight: -12, marginBottom: -6, zIndex: 2 },
  // on desktop the answer has no box: the Copy sits at the top right of its column
  answerBoxActionsPlain: { marginTop: 0, marginRight: -2 },
  messageBubble: { maxWidth: '88%', borderRadius: 27, paddingHorizontal: 16, paddingVertical: 12 },
  userMessageBubble: { borderRadius: 24, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 18, paddingVertical: 13, gap: 8 },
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
  },
  userFileAttachmentName: { fontFamily: FONT.regular, flexShrink: 1, fontSize: 13, lineHeight: 18 },
  messageText: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 23 },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 8 },
  thinkingText: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  chatError: { fontFamily: FONT.regular, width: '100%', maxWidth: 560, alignSelf: 'center', fontSize: 12, lineHeight: 18, paddingHorizontal: 8 },
  retryButton: { alignSelf: 'center', minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 16, justifyContent: 'center', marginTop: 8 },
  retryLabel: { fontFamily: FONT.medium, fontSize: 13 },
  runAway: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 4 },
  runAwayText: { flexShrink: 1, fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  composerArea: { width: '100%', paddingHorizontal: 16, paddingTop: 12, alignItems: 'center', gap: 9, zIndex: 2 },
  composerAnchor: { width: '100%', maxWidth: 680, position: 'relative', zIndex: 10, overflow: 'visible' },
  composerContents: { width: '100%' },
  attachmentOverlay: { zIndex: 80, elevation: 80 },
  drawerOverlay: { zIndex: 100, elevation: 100 },
  attachmentMenu: { position: 'absolute', width: 284, maxWidth: '100%', borderRadius: 26, borderCurve: 'continuous', zIndex: 81, elevation: 81, shadowOpacity: 0.16, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
  attachmentMenuContents: { width: '100%', padding: 8, gap: 2 },
  toolMenuItem: { width: '100%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, paddingVertical: 4, borderRadius: 18 },
  disabledToolMenuItem: { opacity: 0.62 },
  toolMenuIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  toolMenuCopy: { flex: 1, minWidth: 0, gap: 1 },
  toolMenuTitle: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 19 },
  toolMenuDetail: { fontFamily: FONT.regular, fontSize: 10, lineHeight: 14 },
  composer: { width: '100%', minHeight: 60, borderRadius: 30, paddingHorizontal: 6, paddingVertical: 6 },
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
  pendingAttachmentName: { fontFamily: FONT.regular, maxWidth: 105, fontSize: 12, lineHeight: 16, paddingRight: 12 },
  removeAttachmentButton: { position: 'absolute', top: -5, right: -5, width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  // every item is 46 tall and pinned to the bottom, so one line of text sits level with the + and send buttons
  // and a growing message keeps the buttons on its last line
  composerRow: { width: '100%', minHeight: 46, flexDirection: 'row', alignItems: 'flex-end', gap: 5 },
  messageInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    maxHeight: 112,
    fontFamily: FONT.regular,
    fontSize: 16,
    lineHeight: 20,
    paddingHorizontal: 3,
    paddingTop: 13,
    paddingBottom: 13,
    textAlignVertical: 'top',
    includeFontPadding: false,
  },
  composerToolButton: { width: 44, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  sendButton: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  disabledButton: { opacity: 0.7 },
  disclaimer: { fontFamily: FONT.regular, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0, paddingHorizontal: 14, overflow: 'hidden', borderTopRightRadius: 32, borderBottomRightRadius: 32, borderCurve: 'continuous', borderRightWidth: 1, shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 8, height: 0 }, zIndex: 101, elevation: 101 },
  drawerHeader: { width: '100%', minHeight: 52, flexDirection: 'row', alignItems: 'center', marginBottom: 12, paddingHorizontal: 2 },
  drawerBrand: { flexDirection: 'row', alignItems: 'center' },
  drawerWordmark: { fontFamily: FONT.medium, fontSize: 26, lineHeight: 32, letterSpacing: -0.8 },
  drawerSectionLabel: { fontFamily: FONT.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 10, marginLeft: 12 },
  primaryNavigation: { width: '100%', gap: 2 },
  navigationItem: { minHeight: 40, width: '100%', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 10 },
  navigationIcon: { width: 28, alignItems: 'center', justifyContent: 'center' },
  navigationLabel: { flex: 1, fontFamily: FONT.medium, fontSize: 15, lineHeight: 20 },
  recentChats: { flex: 1, minHeight: 120, paddingTop: 4, marginTop: 16 },
  recentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  emptyHistory: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingBottom: 16 },
  recentConversationList: { gap: 2, paddingTop: 2, paddingBottom: 8 },
  conversationScroll: { flex: 1 },
  projectBannerRow: { alignItems: 'center', paddingHorizontal: 16, paddingBottom: 6 },
  projectBanner: { maxWidth: 360, borderRadius: 20, flexDirection: 'row', alignItems: 'center' },
  projectBannerMain: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 13, paddingRight: 4, paddingVertical: 8 },
  projectBannerName: { fontFamily: FONT.medium, flexShrink: 1, fontSize: 13 },
  projectBannerMeta: { fontFamily: FONT.regular, fontSize: 12 },
  projectBannerClose: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: 3 },
  projectRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 22, borderCurve: 'continuous' },
  projectRowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingLeft: 4 },
  projectRowCopy: { flex: 1, gap: 1 },
  projectRowMeta: { fontFamily: FONT.regular, fontSize: 11 },
  projectEditButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  newProjectButton: { marginTop: 14, paddingHorizontal: 18, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  newProjectButtonText: { fontFamily: FONT.medium, fontSize: 14 },
  recentConversationItem: { width: '100%', minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 10 },
  recentConversationTitle: { fontFamily: FONT.regular, flex: 1, fontSize: 14, lineHeight: 19 },
  emptyIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  emptyTitle: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  emptyDescription: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  drawerUtilities: { width: '100%', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  pressed: { opacity: 0.68 },
  wideScreen: { flexDirection: 'row' },
  sidebar: { width: 260, borderRightWidth: 1, paddingHorizontal: 10 },
  recordingWave: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 6 },
  recordingTime: { fontFamily: FONT.medium, fontSize: 13, fontVariant: ['tabular-nums'] },
  headerTitleBlock: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
  headerMoreButton: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  headerTitleBlockWide: { flexShrink: 1, minWidth: 0, justifyContent: 'center' },
  headerTitle: { textAlign: 'center', fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  headerTitleWide: { fontFamily: FONT.medium, fontSize: 15, letterSpacing: -0.2, paddingLeft: 8 },
  headerStatusLine: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 15, marginTop: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  wideColumn: { maxWidth: 760 },
  assistantReplyPlain: { width: '100%', backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 2, paddingVertical: 4 },
  hiddenActions: { opacity: 0 },
  thoughtToggle: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 10, borderRadius: 16, marginLeft: -6, marginBottom: 2 },
  thoughtLabel: { fontFamily: FONT.medium, fontSize: 13 },
  thoughtText: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 20, borderRadius: 14, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 10, marginBottom: 6 },
  chatRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderCurve: 'continuous' },
  chatRowMain: { flex: 1, width: 'auto', minWidth: 0 },
  chatDeleteButton: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  centeredComposer: { width: '100%', maxWidth: 640, alignItems: 'center', marginTop: 22 },
  chatSearch: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, marginTop: 8 },
  chatSearchInput: { flex: 1, minWidth: 0, minHeight: 40, paddingVertical: 8, fontFamily: FONT.regular, fontSize: 14, outlineWidth: 0 },
  historyGroup: { gap: 2, marginBottom: 10 },
  sectionToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12 },
  sectionHeading: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 18 },
  sectionHeadingPad: { paddingHorizontal: 12, paddingVertical: 7 },
  codeElsewhereNote: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, textAlign: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8, alignSelf: 'center' },
  reloadButton: { alignSelf: 'flex-start', minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, marginTop: 14 },
  reloadButtonText: { fontFamily: FONT.medium, fontSize: 14 },
  sectionLink: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 18, marginRight: 12 },
  historyGroupLabel: { fontFamily: FONT.medium, fontSize: 11, lineHeight: 14, marginLeft: 12, marginTop: 4, marginBottom: 4 },
  heroArea: { width: '100%', alignItems: 'center', paddingTop: 8 },
  heroCard: { padding: 26 },
  heroCaption: { fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  heroTitle: { fontFamily: FONT.medium, fontSize: 30, lineHeight: 36, letterSpacing: -0.9, marginTop: 10 },
  heroText: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 22, marginTop: 10 },
});
