import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  DevSettings,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type LayoutChangeEvent,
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
import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator as ImageManipulatorAPI, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { useNetworkState } from 'expo-network';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import Head from '@/components/page-head';
import { HomeCodeNote } from '@/components/chat/code-folder-note';
import { ComposerFooterLine } from '@/components/chat/composer-footer-line';
import { HomeHero } from '@/components/chat/home-hero';
import { ProjectBanner } from '@/components/chat/project-banner';
import { CodePanel, SessionInfoSheet, type SideTab } from '@/components/chat/code-panel';
import { CodeWorkSummary, CodeWorkView, type CodeStatus } from '@/components/chat/code-work';
import { DesktopTitleBar } from '@/components/chat/desktop-title-bar';
import { RightPanel } from '@/components/chat/right-panel';
import { canOpenFolder, closeFolder, openFolder, pickFolder, subscribeToFolder, type OpenFile } from '@/lib/code/folder';
import {
  CODE_MODES,
  answerChange,
  codeModeInfo,
  keepChanges,
  markUndone,
  runCodeTask,
  saveCodeMode,
  savedCodeMode,
  undoChanges,
  ranHere,
  undoable,
  type CodeMode,
  type CodeWork,
} from '@/lib/code/task';
import { canUseDesktopFolder } from '@/lib/code/desktop-folder';
import { isDesktopApp } from '@/lib/desktop-signin';
import { ChatActionsSheet, type ChatActionsTarget } from '@/components/chat/chat-actions-sheet';
import { MessageActionsSheet, type MessageSheetActions } from '@/components/chat/message-actions-sheet';
import { PhoneTopBar } from '@/components/chat/phone-top-bar';
import { useWarmUp } from '@/hooks/use-warm-up';
import { useScreenReader } from '@/hooks/use-screen-reader';
import { Sidebar, type SidebarProps } from '@/components/sidebar/sidebar';
import { SidebarDrawer } from '@/components/sidebar/sidebar-drawer';
import { RAIL_WIDTH, shortcutLabel, useSidebarWidth } from '@/components/sidebar/sidebar-metrics';
import { ResizeHandle } from '@/components/ui/resize-handle';
import { canUseNewChatShortcut, useAppShortcuts } from '@/hooks/use-app-shortcuts';
import { PANEL_RANGE, SIDEBAR_RANGE, usePaneWidths } from '@/hooks/use-pane-widths';
import { OVERLAY_SIDEBAR_MIN, TRAFFIC_LIGHTS_INSET, useDesktopChrome } from '@/hooks/use-desktop-chrome';
import { SidebarRail } from '@/components/sidebar/sidebar-rail';
import { SearchPalette } from '@/components/sidebar/search-palette';
import { useChatNavHistory, type ChatPlace } from '@/hooks/use-chat-nav-history';
import { useSidebarCollapsed } from '@/hooks/use-sidebar-collapsed';
import { personalInstructions, usePreferences, usePreferencesLoaded } from '@/lib/preferences';
import { DotGrid } from '@/components/dot-grid';
import { appAlert } from '@/components/app-dialog';
import { AssistantMarkdown } from '@/components/assistant-markdown';
import { useStableColorScheme } from '@/components/auth/auth-ui';
import { ComposerOptions } from '@/components/chat/composer-options';
import { CommandChip } from '@/components/composer/command-chip';
import { CommandSheet } from '@/components/composer/command-sheet';
import { Composer } from '@/components/composer/composer';
import { SystemNote } from '@/components/chat/system-note';
import { useChatCommands } from '@/hooks/use-chat-commands';
import { ThinkingIndicator } from '@/components/chat/thinking-indicator';
import { ThinkingRow } from '@/components/chat/thinking-row';
import { ThreadFade } from '@/components/chat/thread-fade';
import { UserMessage } from '@/components/chat/user-message';
import { PlanCard, researchReplyText } from '@/components/chat/plan-card';
import { SourcesButton } from '@/components/chat/sources-button';
import { SourcesPanel, SourcesSheet } from '@/components/chat/sources-sheet';
import { AUTO_MODEL_ID, getModelChoice, modelForMessage, modelName } from '@/lib/jarvis-models';
import { JumpToLatest } from '@/components/chat/jump-to-latest';
import { MessageActions } from '@/components/chat/message-actions';
import { ReplyActionButton } from '@/components/chat/reply-action-button';
import { ReplyIcon } from '@/components/chat/reply-icons';
import { replyLanguage } from '@/lib/speaking-voice';
import { usePip } from '@/components/pip/use-pip';
import { GlassBackdrop, glassSurface, useGlassMode } from '@/components/glass';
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
  ReplyCutOffError,
  ReplyStoppedError,
  RunDetachedError,
  streamJarvisReply,
  type ChatAttachment,
  type ChatTurn,
  type CitedSource,
  type ReplyProgress,
} from '@/lib/jarvis-chat';
import { createPendingReplies, TEMPORARY_CHAT, type PendingReply, type ReplyStates } from '@/lib/pending-replies';
import { catchUpRun, stopResearchRun } from '@/lib/research-run';
import { transcribeRecording } from '@/lib/jarvis-voice';
import { markdownToPlainText } from '@/lib/markdown-text';
import { whenOnScreen } from '@/lib/on-screen';
import { readPickedTextFile } from '@/lib/read-picked-text';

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

/**
 * The thread's layout (from the conversation spec): a centred column, 760 wide in Jarvis Chat and 800 in Jarvis Code,
 * with 28 points of side padding on desktop (14 on phones); 20 points from your message to Jarvis's reply and 28 from
 * a reply to your next message.
 */
const CHAT_COLUMN = 760;
const CODE_COLUMN = 800;
const USER_GAP = 28;
const REPLY_GAP = 20;
const THREAD_BOTTOM = 24;

const isHovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

type NavigationItem = 'New chat' | 'Search' | 'Projects' | 'Library' | 'Settings';
type SavedConversation = { id: string; title: string; messages: ChatTurn[]; projectId?: string | null; updatedAt?: string; mode?: Workspace };
/** A reply being written, as its chat shows it */
type LiveReply = {
  /** a Jarvis Code task: its steps so far, and what Jarvis says */
  code: { work: CodeWork; reply: string } | null;
  /** an answer: the model's thinking, then its text (see streamJarvisReply) */
  answer: ReplyProgress | null;
  /** the model that's writing it */
  model: string;
  /** when you asked, for the seconds shown while you wait */
  since?: number;
};
const NOTHING_YET: LiveReply = { code: null, answer: null, model: 'a free model' };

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
  const { width } = useWindowDimensions();
  useWarmUp();
  // phones and small windows: the thread's tighter padding and wider bubbles
  const narrowThread = width < 768;
  // phones and tablets in portrait (no persistent sidebar): the floating top bar [☰] title [⋯] [✎]
  const floatingBar = width < 1024;
  // phones: the top bar floats over the thread, which starts under it (measured, as the project banner adds to it)
  const [phoneBarHeight, setPhoneBarHeight] = useState(0);
  // phones: a long-pressed reply's actions, shown as a sheet
  const [messageSheet, setMessageSheet] = useState<MessageSheetActions | null>(null);
  // the phone apps: replies open their actions with a long press (the web, and screen readers, keep the row under every reply)
  const screenReader = useScreenReader();
  const longPressReplies = narrowThread && Platform.OS !== 'web' && !screenReader;
  const threadTop = floatingBar ? (narrowThread ? 14 : 28) + phoneBarHeight : 28;
  const threadPad = narrowThread ? 16 : 28;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [incognitoMode, setIncognitoMode] = useState(false);
  const [normalMessages, setNormalMessages] = useState<ChatTurn[]>([]);
  const [incognitoMessages, setIncognitoMessages] = useState<ChatTurn[]>([]);
  const chatHistory = useChatHistory();
  const { saveConversation } = chatHistory;
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  // Replies being written stay with their chat (src/lib/pending-replies.ts): the screen shows the one of the chat that's
  // open, so you can leave a chat and come back to it while Jarvis answers
  const [replyStates, setReplyStates] = useState<ReplyStates<LiveReply>>({});
  const [replies] = useState(() => createPendingReplies<LiveReply>(setReplyStates));
  const openChatKey = incognitoMode ? TEMPORARY_CHAT : activeConversationId;
  const replyState = openChatKey === null ? undefined : replyStates[openChatKey];
  const isSending = replyState?.live !== undefined;
  const codeLive = replyState?.live?.code ?? null;
  const liveReply = replyState?.live?.answer ?? null;
  const liveModelLabel = replyState?.live?.model ?? NOTHING_YET.model;
  const replyFailure = replyState?.failure ?? null;
  // the chat that's open at this moment, and whether the temporary one covers it, for a reply that ends later: the state
  // that reply knows is from when you sent your message
  const openChatNow = useRef<string | null>(null);
  const temporaryNow = useRef(false);
  // Jarvis Chat or Jarvis Code: each has its own chats, and Code answers with programming instructions
  // null until you switch or open a chat: then the side from Settings → General (Jarvis Chat unless changed)
  // Settings → General picks the side once, when this visit starts: changing it later never moves the open chat
  const preferences = usePreferences();
  const preferencesLoaded = usePreferencesLoaded();
  const [workspaceChoice, setWorkspace] = useState<Workspace | null>(null);
  const [startingWorkspace, setStartingWorkspace] = useState<Workspace | null>(null);
  if (startingWorkspace === null && preferencesLoaded) setStartingWorkspace(preferences.defaultWorkspace);
  const workspace: Workspace = workspaceChoice ?? startingWorkspace ?? 'chat';
  // Jarvis Code's project folder (Chrome and Edge on a computer) and its permission mode
  const codeFolder = useSyncExternalStore(subscribeToFolder, openFolder, () => null);
  // the mode you picked last in this browser (only drawn once a folder is open, so the server's page needn't know it)
  const [codeMode, setCodeModeState] = useState<CodeMode>(savedCodeMode);
  const codeModeRef = useRef<CodeMode>(codeMode);
  // the session panel: docked beside the chat on wide screens (you can hide it), and a sheet from the bottom on narrow
  // ones; with the file open in its editor
  // the session panel on wide screens: null until you toggle it (then open only while a Code chat has something to show)
  const [panelChoice, setPanelShown] = useState<boolean | null>(null);
  const [sideOpen, setSideOpen] = useState(false);
  const [sideTab, setSideTab] = useState<SideTab>('files');
  const [codeEditing, setCodeEditing] = useState<OpenFile | null>(null);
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
  // the sidebar's search box, opened by its Search row (or Cmd/Ctrl+K on the web)
  const [searchOpen, setSearchOpen] = useState(false);
  // wide windows: the same search as a centred box over the app (Cmd/Ctrl+K, or the sidebar's Search row)
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recentsCollapsed, setRecentsCollapsed] = useState(false);
  // wide windows: the sidebar collapsed to its 56-point rail (Cmd/Ctrl+B), remembered for each account
  const [sidebarCollapsed, setSidebarCollapsed] = useSidebarCollapsed();
  // the wide window's sidebar and right panel: dragged wider or narrower on the web with a mouse, remembered here
  const paneWidths = usePaneWidths();
  const touchSidebarWidth = useSidebarWidth();
  // the chat whose "⋯" menu is open (Rename, Move to project, Delete)
  const [chatActions, setChatActions] = useState<ChatActionsTarget | null>(null);
  const [message, setMessage] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [isPreparingAttachment, setIsPreparingAttachment] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  // what the last "/" command did, as a centered note in the thread (until the next message)
  const [commandNote, setCommandNote] = useState<string | null>(null);
  // the pages an answer cites, while their list is open
  const [sourcesShown, setSourcesShown] = useState<CitedSource[] | null>(null);
  const replyEndedAt = useRef(0);
  const [expandedThoughts, setExpandedThoughts] = useState<Set<number>>(() => new Set());
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const messageListRef = useRef<FlatList<ChatTurn>>(null);
  // set when a saved chat opens: its rows lay out over a few frames, so keep jumping to the latest message until
  // they settle (a short window, so it never fights someone scrolling up)
  const jumpToLatest = useRef(false);
  // whether the chat is scrolled to its end: a reply being written is only followed from there, and the round
  // "jump to latest" button shows once you have scrolled up a little way
  const atThreadEnd = useRef(true);
  const [showJump, setShowJump] = useState(false);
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
  const conversationIdCounter = useRef(0);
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
  // (the live part measures its own 20-point gap above it)
  const LIST_PADDING = threadTop + THREAD_BOTTOM;
  const pinnedTail = pinnedHeights.user + (pinnedHeights.reply ? REPLY_GAP + pinnedHeights.reply : 0) + pinnedHeights.live;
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
      // (a message after the first has its gap above it, inside its row)
      messageListRef.current?.scrollToIndex({ index: pinnedIndex, viewPosition: 0, viewOffset: threadTop - (pinnedIndex > 0 ? USER_GAP : 0), animated: false });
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

  /** Puts a saved chat on screen, or a new one (null). A reply still on its way there comes back with it */
  const showChat = (id: string | null, messages: ChatTurn[]) => {
    openChatNow.current = id;
    setActiveConversationId(id);
    setNormalMessages(replies.reopen(id, messages));
    setModelNotice(null);
  };

  /** Turns the temporary chat on or off. Either way it starts empty, and a reply on its way in it stops */
  const setTemporary = (on: boolean) => {
    temporaryNow.current = on;
    replies.drop(TEMPORARY_CHAT);
    setIncognitoMode(on);
    setIncognitoMessages([]);
    setTemporaryConversations([]);
    setModelNotice(null);
  };

  /** Shows other messages in the temporary chat: a reply on its way to the ones before stops */
  const showTemporaryMessages = (messages: ChatTurn[]) => {
    replies.drop(TEMPORARY_CHAT);
    setIncognitoMessages(messages);
    setModelNotice(null);
  };

  /** An opened chat starts at its latest message: its rows lay out over a few frames, so it jumps there for a moment */
  const jumpToEnd = () => {
    jumpToLatest.current = true;
    setTimeout(() => {
      jumpToLatest.current = false;
    }, 1500);
  };

  const startNewChat = () => {
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
    archiveConversation(activeMessages, incognitoMode);
    if (incognitoMode) showTemporaryMessages([]);
    else showChat(null, []);
    setDrawerOpen(false);
    Keyboard.dismiss();
  };

  // the keyboard shortcuts (useAppShortcuts, further down) stay quiet while another screen (Settings) is open on top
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

  // Settings → Delete all chats: leave the open chat too, without saving it again (unless you started it since)
  useEffect(
    () =>
      onHistoryCleared({
        starting: () => replies.dropSaved(),
        done: (gone) => {
          gone.forEach(replies.drop);
          if (openChatNow.current === null || !gone.has(openChatNow.current)) return;
          openChatNow.current = null;
          setChatError(null);
          setNormalMessages([]);
          setActiveConversationId(null);
        },
      }),
    [replies],
  );

  // You logged out, or someone else signed in: what Jarvis was still doing here stops, and it leaves your folder
  const personId = session?.user.id;
  useEffect(
    () => () => {
      replies.dropAll();
      closeFolder();
    },
    [personId, replies],
  );

  // deleting asks first; it removes the chat from this device and from your account (so every device)
  const confirmDeleteConversation = (conversation: SavedConversation) => {
    const remove = () => {
      if (incognitoMode) {
        setTemporaryConversations((current) => current.filter((item) => item.id !== conversation.id));
        return;
      }
      // a reply still on its way stops, and doesn't save the chat again
      replies.drop(conversation.id);
      chatHistory.deleteConversation(conversation.id);
      if (conversation.id === activeConversationId) {
        setChatError(null);
        showChat(null, []);
      }
    };
    const title = conversation.title || 'this chat';
    appAlert('Delete chat?', `\u201c${title}\u201d will be removed from all your devices. This can\u2019t be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);
  };

  const toggleIncognito = () => {
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
    setTemporary(!incognitoMode);
    Keyboard.dismiss();
  };

  const openConversation = (conversation: SavedConversation) => {
    archiveConversation(activeMessages, incognitoMode);
    if (incognitoMode) {
      showTemporaryMessages([...conversation.messages]);
      setTemporaryConversations((current) => current.filter((item) => item.id !== conversation.id));
    } else {
      showChat(conversation.id, [...conversation.messages]);
      setActiveProjectId(conversation.projectId ?? null);
    }
    jumpToEnd();
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
    setDrawerOpen(false);
    Keyboard.dismiss();
  };

  const branchFromReply = (messageIndex: number) => {
    const branchMessages = activeMessages.slice(0, messageIndex + 1);
    if (activeMessages[messageIndex]?.role !== 'assistant' || branchMessages.length === 0) return;

    archiveConversation(activeMessages, incognitoMode);
    if (incognitoMode) showTemporaryMessages(branchMessages);
    else {
      // A branch becomes its own saved chat; the original stays as it was.
      const branchId = createConversationId();
      showChat(branchId, branchMessages);
      saveConversation(branchId, `${conversationTitle(branchMessages)} (branch)`, branchMessages, activeProjectId, workspace);
    }
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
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
    if (incognitoMode) setTemporary(false);
    showChat(conversation.id, [...conversation.messages]);
    setActiveProjectId(conversation.projectId ?? null);
    // a Code chat opens in Jarvis Code, a normal chat in Jarvis Chat
    setWorkspace(conversation.mode ?? 'chat');
    jumpToEnd();
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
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
    if (incognitoMode) setTemporary(false);
    setActiveProjectId(projectId);
    showChat(null, []);
    setMessage('');
    setPendingAttachments([]);
    setChatError(null);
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
      setMessage('');
      setChatError('Type what you want to search, then choose + → Plugins → Search the web.');
      return;
    }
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

  /** Your message is on its way: it's saved, shown at the top of its chat, and Jarvis's reply starts under it */
  const beginReply = (temporary: boolean, messages: ChatTurn[], live: LiveReply, emptyBox: boolean): PendingReply => {
    const chat = temporary ? TEMPORARY_CHAT : (activeConversationId ?? createConversationId());
    const reply = replies.start(chat, messages, live);
    if (temporary) setIncognitoMessages(messages);
    else {
      // Normal chats are saved when sent and again when the reply arrives, so
      // nothing is lost if the reply fails or the app closes in between.
      saveConversation(chat, conversationTitle(messages), messages, activeProjectId, workspace);
      showChat(chat, messages);
    }
    if (emptyBox) {
      setMessage('');
      setPendingAttachments([]);
    }
    setChatError(null);
    setModelNotice(null);
    setPinned({ index: messages.length - 1, content: messages[messages.length - 1]?.content ?? '' });
    setPinnedHeights({ user: 0, reply: 0, live: 0 });
    scrollAfterSend.current = true;
    pip.setStatus('loading');
    Keyboard.dismiss();
    return reply;
  };

  /** Adds a reply (or what there is of it) to its chat, also when you're in another chat by now; not to a deleted one */
  const keepReply = (reply: PendingReply, turn: ChatTurn) => {
    if (reply.dropped) return;
    const messages = [...reply.messages, turn];
    if (reply.chat === TEMPORARY_CHAT) setIncognitoMessages(messages);
    else {
      saveConversation(reply.chat, conversationTitle(messages), messages);
      if (openChatNow.current === reply.chat) setNormalMessages(messages);
    }
  };

  const isOnScreen = (reply: PendingReply) =>
    !reply.dropped && reply.chat === (temporaryNow.current ? TEMPORARY_CHAT : openChatNow.current);

  /** However it ended, its chat stops waiting for it */
  const endReply = (reply: PendingReply) => {
    if (isOnScreen(reply)) replyEndedAt.current = Date.now();
    replies.finish(reply);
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
    const pending = beginReply(temporary, nextMessages, NOTHING_YET, !unanswered && typed);
    try {
      const { work, reply } = await runCodeTask({
        chatId: temporary ? null : pending.chat,
        earlier: nextMessages.slice(0, -1),
        text: taskText,
        folder,
        mode: () => codeModeRef.current,
        signal: pending.controller.signal,
        onUpdate: (liveWork, liveText) => replies.update(pending, { ...NOTHING_YET, code: { work: liveWork, reply: liveText } }),
      });
      keepReply(pending, { role: 'assistant', content: reply, work });
      pip.setStatus(work.status === 'failed' ? 'idle' : 'success');
      setTimeout(() => pip.setStatus('idle'), 1400);
      if (!isOnScreen(pending)) return { ok: false, error: 'This conversation changed.' };
      return reply ? { ok: true, reply } : { ok: false, error: work.status === 'stopped' ? 'Stopped.' : 'Jarvis didn’t finish this task.' };
    } finally {
      endReply(pending);
    }
  };

  /** The plan card's answer: carry the plan out in that mode, or keep planning */
  /** Opens a file of the project folder in the editor, or closes the editor (null) */
  const editCodeFile = (path: string | null) => setCodeEditing(path !== null && codeFolder ? { folder: codeFolder.id, path } : null);

  /** Opens the session panel (or sheet) on a tab, with a file in its editor if one is given */
  const showSide = (tab: SideTab, file: string | null = null) => {
    setSideTab(tab);
    editCodeFile(file);
    // wide screens: the right panel (in place of a reply's sources, if they were open); phones: a sheet
    if (width >= 1024) {
      setSourcesShown(null);
      setPanelShown(true);
    } else setSideOpen(true);
  };
  const toggleSide = () => (width >= 1024 ? toggleRightPanel() : setSideOpen((open) => !open));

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
  const undoReply = async (index: number): Promise<number> => {
    const turn = activeMessages[index];
    if (!turn?.work) return 0;
    const { undone, leftAlone, deleteYourself } = await undoChanges(madeChanges(turn.work));
    if (undone.length) {
      // the chat may have gone on while the files were put back, so this marks the changes in the messages it has now
      const mark = (messages: ChatTurn[]) => markUndone(messages, undone);
      replies.amend(openChatKey, mark);
      if (incognitoMode) setIncognitoMessages(mark);
      else {
        setNormalMessages(mark);
        if (activeConversationId) chatHistory.updateConversation(activeConversationId, { messages: mark });
      }
    }
    // what was undone shows under the reply; this says only what wasn't
    const notes = [
      leftAlone.length ? `Left alone, because they changed since or their folder was closed: ${[...new Set(leftAlone)].join(', ')}.` : '',
      deleteYourself.length ? `The app doesn’t delete files. Delete these new files yourself: ${[...new Set(deleteYourself)].join(', ')}.` : '',
    ].filter(Boolean);
    if (notes.length) setModelNotice(notes.join(' '));
    else if (!undone.length) setModelNotice('There was nothing left to undo.');
    return undone.length;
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
    const chosenModel = modelForMessage(getModelChoice(), attachments.some((item) => item.kind === 'image'));
    const startedAt = Date.now();
    const live: LiveReply = { ...NOTHING_YET, since: startedAt, ...(chosenModel === AUTO_MODEL_ID ? {} : { model: modelName(chosenModel) }) };
    const pending = beginReply(mode, nextMessages, live, !fromVoice && !unanswered);

    try {
      let answeredAt = 0;
      let runSaved = false;
      const answer = await streamJarvisReply(messagesForRequest, {
        signal: pending.controller.signal,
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
        replies.update(pending, { ...live, answer: progress });
        // a research run started: keep it with the chat, so after a refresh the app can follow it to the end
        if (progress.run && !runSaved && !mode && !pending.dropped) {
          runSaved = true;
          const withRun: ChatTurn[] = [...pending.messages, { role: 'assistant', content: '', run: progress.run, sources: progress.sources }];
          saveConversation(pending.chat, conversationTitle(withRun), withRun);
        }
      });
      const reply = answer.reply;
      // how long the model thought before it started answering
      const thoughtMs = (answeredAt || Date.now()) - startedAt;
      // say so when the picked model was busy or retired and Auto answered instead
      if (answer.fellBack && __DEV__) console.warn(`[jarvis] ${chosenModel} fell back: ${answer.fallbackReason}`);
      if (answer.fellBack && isOnScreen(pending)) {
        const why = answer.fallbackReason?.startsWith('429') ? 'is busy right now' : 'couldn\u2019t answer this time';
        setModelNotice(`${modelName(chosenModel)} ${why}, so Auto answered with ${modelName(answer.model)}.`);
      }
      keepReply(pending, {
        role: 'assistant',
        content: reply,
        ...(answer.thinking ? { thinking: answer.thinking, thoughtMs } : {}),
        ...(answer.sources.length ? { sources: answer.sources } : {}),
        ...(answer.run ? { run: answer.run } : {}),
      });
      pip.setStatus('success');
      setTimeout(() => pip.setStatus('idle'), 1400);
      if (!isOnScreen(pending)) return { ok: false, error: 'This conversation changed.' };
      return { ok: true, reply };
    } catch (error) {
      if (error instanceof RunDetachedError) {
        // the connection dropped, but the research carries on on the server: the reply follows it from here
        pip.setStatus('idle');
        keepReply(pending, { role: 'assistant', content: '', run: error.run, sources: error.sources });
        return { ok: false, error: 'The connection dropped while Jarvis was researching.' };
      }
      if (error instanceof ReplyStoppedError || error instanceof ReplyCutOffError) {
        // you stopped it, or the connection dropped halfway: keep what was already written (and thought), like any other reply
        pip.setStatus('idle');
        const { answer: partialAnswer, thinking: partialThinking, sources: partialSources } = error.partial;
        if (partialAnswer) {
          // only the pages the part that was written cites
          const cited = partialSources.filter((source) => partialAnswer.includes(`[${source.id}]`));
          keepReply(pending, {
            role: 'assistant',
            content: partialAnswer,
            ...(partialThinking ? { thinking: partialThinking, thoughtMs: Date.now() - startedAt } : {}),
            ...(cited.length ? { sources: cited } : {}),
          });
        }
        const cutOff = error instanceof ReplyCutOffError;
        if (isOnScreen(pending)) {
          setModelNotice(
            cutOff ? 'The connection dropped, so this reply isn’t finished.' : partialAnswer ? 'You stopped this reply.' : 'You stopped Jarvis before it answered.',
          );
        }
        return { ok: false, error: cutOff ? error.message : 'Stopped.' };
      }
      const failure = error instanceof Error ? error.message : 'Jarvis could not send a reply. Try again.';
      pip.setStatus('idle');
      pip.error();
      // its chat shows this with a Retry button, also when you come back to it later
      replies.fail(pending, failure);
      return { ok: false, error: failure };
    } finally {
      endReply(pending);
    }
  };

  const stopReply = () => {
    const run = liveReply?.run;
    if (run?.status === 'running') {
      // research runs on the server, which stops it; the reply then ends with what it found so far
      void stopResearchRun(run.id).catch(() => replies.stop(openChatKey));
      return;
    }
    replies.stop(openChatKey);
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

  // Dictation: what was recorded goes into the message box as text. A call or leaving the app ends it early, and
  // what was said until then is still written down.
  const writeDown = useCallback(async (recording: Promise<string | null>) => {
    setIsTranscribing(true);
    try {
      const uri = await recording;
      if (!uri) return;
      await whenOnScreen();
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
  }, []);
  const voiceInput = useVoiceRecorder(writeDown);
  const { stop: stopVoiceInput } = voiceInput;
  const finishVoiceInput = useCallback(() => writeDown(stopVoiceInput()), [writeDown, stopVoiceInput]);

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
    setChatError(null);
    setVoiceModeOpen(true);
  };

  const wide = width >= 1024;
  // the desktop app's window (wide layout only): seeThrough leaves the sidebar clear so the window's material shows
  // (the thread keeps its own colour); windowButtons makes room for the macOS window buttons and lets the empty title
  // bar and sidebar header move the window
  const desktopChrome = useDesktopChrome();
  const seeThrough = desktopChrome.seeThrough && wide;
  const windowButtons = desktopChrome.overlay && wide;
  const sidebarMin = windowButtons ? OVERLAY_SIDEBAR_MIN : SIDEBAR_RANGE.min;
  const icon = (name: IconName, fallback: string, color = colors.icon, size = 21) => {
    const platformName: { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol } = {
      ios: name,
      android: androidSymbolNames[name],
      web: androidSymbolNames[name],
    };
    return (
      <SymbolView
        name={platformName}
        fallback={<Text style={{ color, fontFamily: FONT.regular, fontSize: size, lineHeight: size + 2 }}>{fallback}</Text>}
        tintColor={color}
        size={size}
      />
    );
  };

  // back and forward in the sidebar header: the chats opened in this visit (not in a temporary chat)
  const chatNavHistory = useChatNavHistory({
    current: { id: activeConversationId, workspace },
    enabled: !incognitoMode,
    exists: (id) => chatHistory.conversations.some((item) => item.id === id),
  });
  const goToPlace = (place: ChatPlace | null) => {
    if (!place) return;
    if (place.id) openChatById(place.id);
    else {
      startNewChat();
      setWorkspace(place.workspace);
    }
  };

  // wide windows search in the palette; narrower ones in the drawer's search box
  const openSearchPalette = () => {
    setSearchOpen(false);
    setChatQuery('');
    setPaletteOpen(true);
  };
  const openSidebarProjects = () => {
    setSidebarCollapsed(false);
    setShowAllChats(false);
    setShowProjects(true);
    void projectStore.refresh();
  };

  // the sidebar's contents: the same in the wide column and in the phone drawer
  const sidebarProps: Omit<SidebarProps, 'drawer' | 'onCollapse'> = {
    history: {
      canBack: chatNavHistory.canBack,
      canForward: chatNavHistory.canForward,
      back: () => goToPlace(chatNavHistory.back()),
      forward: () => goToPlace(chatNavHistory.forward()),
    },
    workspace,
    onWorkspace: changeWorkspace,
    onNewChat: () => chooseNavigation('New chat'),
    search: {
      open: searchOpen,
      query: chatQuery,
      onToggle: () => (wide ? openSearchPalette() : chooseNavigation('Search')),
      onQuery: (text) => {
        setChatQuery(text);
        setShowProjects(false);
      },
      inputRef: searchInputRef,
    },
    onLibrary: () => chooseNavigation('Library'),
    projects: {
      shown: showProjects,
      onToggle: () => chooseNavigation('Projects'),
      list: projectStore.projects,
      active: activeProject,
      chatCount: (projectId) => workspaceConversations.filter((conversation) => conversation.projectId === projectId).length,
      onOpen: enterProject,
      onEdit: openProjectEditor,
      onNew: () => openProjectEditor(),
      onNewChatInProject: () => {
        if (activeProject) enterProject(activeProject.id);
      },
    },
    chats: {
      list: searchedConversations,
      total: visibleConversations.length,
      activeId: incognitoMode ? null : activeConversationId,
      menuOpenId: chatActions?.id ?? null,
      showAll: showAllChats,
      onToggleShowAll: () => setShowAllChats((all) => !all),
      collapsed: recentsCollapsed,
      onToggleCollapsed: () => setRecentsCollapsed((collapsed) => !collapsed),
      onOpen: (chat) => {
        const conversation = searchedConversations.find((item) => item.id === chat.id);
        if (conversation) openConversation(conversation);
      },
      onMenu: (chat) => setChatActions({ id: chat.id, title: chat.title, projectId: chat.projectId ?? null }),
    },
    onNavigate: () => setDrawerOpen(false),
  };

  // on desktop an empty chat puts the message box right under Pip; it moves to the bottom once you send
  const centerComposer = wide && !hasConversation;
  // a Jarvis Code change is waiting for Allow or Deny in the thread
  const awaitingApproval = isSending && !!codeLive?.work.items.some((item) => item.kind === 'change' && item.state === 'asking');
  // the thread's column, and the message box under it, are this wide at most
  const threadColumn = workspace === 'code' ? CODE_COLUMN : CHAT_COLUMN;
  // Shift+Tab in the message box, with a folder open: Manual → Accept edits → Auto → Plan → Manual
  const cycleCodeMode = () => {
    const index = CODE_MODES.findIndex((option) => option.id === codeModeRef.current);
    const next = CODE_MODES[(index + 1) % CODE_MODES.length]!.id;
    setCodeMode(next);
    setModelNotice(`${codeModeInfo(next).label}: ${codeModeInfo(next).detail}`);
  };
  const codeFolderOpen = codeActive && !!codeFolder;
  const composerPlaceholder = awaitingApproval
    ? 'Answer the approval above'
    : voiceInput.isRecording
      ? `Listening… ${formatRecordingDuration(voiceInput.durationMillis)}`
      : isTranscribing
        ? 'Transcribing…'
        : !isOnline
          ? 'Offline — reconnect to send a message'
          : workspace === 'code'
            ? 'Ask Jarvis to build, fix or explain…'
            : hasConversation
              ? 'Reply to Jarvis…'
              : 'How can I help you today?';
  // ---- the "/" commands (the list is shared with the terminal app: cli/lib/commands.js)
  // a command's note fades out of the way after a while, so it isn't left under a chat it doesn't belong to
  useEffect(() => {
    if (!commandNote) return;
    const timer = setTimeout(() => setCommandNote(null), 10_000);
    return () => clearTimeout(timer);
  }, [commandNote]);
  const lastAnswerIndex = activeMessages.findLastIndex((turn) => turn.role === 'assistant' && !!turn.content.trim());
  const undoIndex = activeMessages.findLastIndex((turn) => !!turn.work && undoable(madeChanges(turn.work)).length > 0);
  const undoWork = undoIndex >= 0 ? activeMessages[undoIndex]?.work : undefined;
  const savedConversation =
    !incognitoMode && activeConversationId ? chatHistory.conversations.find((item) => item.id === activeConversationId) : undefined;
  const slash = useChatCommands({
    message,
    setMessage,
    focusInput: () => setTimeout(() => inputRef.current?.focus(), 0),
    side: workspace,
    narrow: narrowThread,
    note: setCommandNote,
    onSendMessage: () => {
      setCommandNote(null);
      void sendMessage();
    },
    sendText: (text) => {
      setCommandNote(null);
      void sendMessage(text);
    },
    busy: isSending,
    temporary: incognitoMode,
    conversation: savedConversation ? { id: savedConversation.id, title: savedConversation.title } : null,
    lastReplyIndex: lastAnswerIndex >= 0 ? lastAnswerIndex : null,
    startNewChat,
    changeWorkspace,
    openVoiceMode,
    voiceDisabledReason: !isOnline ? 'You are offline' : voiceInput.isRecording || isTranscribing ? 'Finish dictating first' : undefined,
    chooseFiles: () => void chooseFiles(),
    choosePhotos: () => void choosePhotos(),
    attachDisabledReason: pendingAttachments.length >= 3 ? 'You can attach up to 3 items to one message' : undefined,
    imagesDisabledReason: codeFolderOpen ? 'With a project folder open, Jarvis Code reads text only' : undefined,
    searchWeb: (query) =>
      void Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(query)}`).catch(() => setChatError('Jarvis could not open web search.')),
    saveLastReply: (index) => {
      if (!activeConversationId || savedReplies.isSaved(replySourceKey(activeConversationId, index))) return false;
      toggleSavedReply(index, activeMessages[index]?.content ?? '');
      return true;
    },
    branchFrom: branchFromReply,
    rename: (id, title) => chatHistory.updateConversation(id, { title }),
    deleteChat: () => {
      if (savedConversation) confirmDeleteConversation(savedConversation);
    },
    openProjects: () => {
      if (wide) openSidebarProjects();
      else {
        setShowAllChats(false);
        setShowProjects(true);
        void projectStore.refresh();
        setDrawerOpen(true);
      }
    },
    folderSupported: workspace === 'code' && folderSupported,
    folderOpen: codeFolderOpen,
    pickFolder: () => void pickCodeFolder(),
    setPlanMode: () => setCodeMode('plan'),
    showSide: workspace === 'code' && (codeActive || activeMessages.some((turn) => turn.work)) ? showSide : null,
    undoTarget: undoWork ? { index: undoIndex, count: undoable(madeChanges(undoWork)).length } : null,
    undo: undoReply,
  });

  // the project for a new chat, and Jarvis Code's folder: pills in the message box's toolbar in wide windows,
  // a row under it on narrower ones
  const composerOptions = (inline: boolean) => (
    <ComposerOptions
      inline={inline}
      projects={projectStore.projects}
      projectId={activeProjectId}
      showProject={!incognitoMode && !hasConversation}
      // a new chat can change project without losing what you've typed
      onPickProject={setActiveProjectId}
      onNewProject={() => openProjectEditor()}
      code={codeActive ? { folder: codeFolder, busy: isSending, onPickFolder: () => void pickCodeFolder(), onCloseFolder: closeFolder } : undefined}
    />
  );
  const composerBox = (
    <Composer
      home={!hasConversation}
      // wide windows: three lines tall on the empty screen
      homeLines={wide ? 3 : 2}
      narrow={narrowThread}
      maxWidth={narrowThread ? undefined : threadColumn}
      message={message}
      onChangeMessage={(text) => {
        setMessage(text);
        pip.typed(text.length);
      }}
      inputRef={inputRef}
      onFocusChange={setComposerFocused}
      placeholder={composerPlaceholder}
      attachments={pendingAttachments}
      onRemoveAttachment={removePendingAttachment}
      preparingAttachment={isPreparingAttachment}
      recordingView={
        voiceInput.isRecording ? (
          <View style={styles.recordingWave} accessibilityLabel="Listening">
            <DotWave level={normalizeMicLevel(voiceInput.metering)} mode="listen" color={colors.primaryText} columns={14} rows={3} dot={4.5} gap={3} />
            <Text style={[styles.recordingTime, { color: colors.secondaryText }]}>{formatRecordingDuration(voiceInput.durationMillis)}</Text>
          </View>
        ) : null
      }
      transcribing={isTranscribing}
      online={isOnline}
      sending={isSending}
      awaitingApproval={awaitingApproval}
      sendWith={preferences.sendWith}
      onSend={slash.send}
      onStop={stopReply}
      onToggleDictation={() => void toggleVoiceInput()}
      // a reply that has only just ended: the tap was meant for Stop, not for voice mode
      onVoiceMode={() => {
        if (Date.now() - replyEndedAt.current > 800) openVoiceMode();
      }}
      code={codeFolderOpen ? { mode: codeMode, onMode: setCodeMode, onCycle: cycleCodeMode } : undefined}
      renderSlashMenu={slash.chip ? undefined : slash.renderSlashMenu}
      onSlashKey={slash.onSlashKey}
      slashActiveId={slash.activeOptionId}
      commandChip={slash.chip ? <CommandChip command={slash.chip} onRemove={slash.removeChip} /> : null}
      onRemoveChip={slash.removeChip}
      picker={slash.picker}
      onClosePicker={slash.closePicker}
      plus={{
        onFiles: () => void chooseFiles(),
        onPhotos: () => void choosePhotos(),
        // phones only: on a computer's browser the camera just opens the file picker again
        onCamera: Platform.OS !== 'web' || narrowThread ? () => void chooseCamera() : undefined,
        imagesDisabledReason: codeFolderOpen ? 'With a project folder open, Jarvis Code reads text only' : undefined,
        attachDisabledReason: pendingAttachments.length >= 3 ? 'You can attach up to 3 items to one message' : undefined,
        onSearchWeb: () => void openWebSearch(),
        code: codeFolderOpen ? { mode: codeMode, onMode: setCodeMode, onChangeFolder: isSending ? undefined : () => void pickCodeFolder() } : undefined,
        showModel: !codeFolderOpen,
        onVoiceMode: openVoiceMode,
        voiceDisabledReason: !isOnline ? 'You are offline' : voiceInput.isRecording || isTranscribing ? 'Finish dictating first' : undefined,
        // phones: the commands as a sheet to search; a computer: "/" typed in the box opens the menu
        onCommands: narrowThread
          ? slash.openSheet
          : () => {
              setMessage('/');
              setTimeout(() => inputRef.current?.focus(), 0);
            },
      }}
      tools={wide ? composerOptions(true) : undefined}
      footer={wide ? undefined : composerOptions(false)}
    />
  );
  // under the message box: wide windows say the folder and branch in Jarvis Code (or that Jarvis can be wrong)
  const composerFooter = wide ? (
    <ComposerFooterLine folder={codeFolderOpen ? codeFolder : null} />
  ) : (
    <Text style={[styles.disclaimer, { color: colors.tertiaryText }]}>Jarvis is AI and can make mistakes. Verify responses.</Text>
  );

  // ---- Jarvis Code's session panel and status
  // the sheet shows on phones too (no folder there), for the changes saved with a Code chat
  // the session panel's button is always there, on both sides; it opens by itself only for a Code chat with work
  const codeSideAvailable = true;
  const codeHasSession = workspace === 'code' && (codeActive || activeMessages.some((turn) => turn.work));
  const panelShown = panelChoice ?? codeHasSession;
  const codeSideProps = {
    folder: codeActive ? codeFolder : null,
    canOpen: codeActive,
    works: activeMessages.map((turn) => turn.work).concat(codeLive ? [codeLive.work] : []),
    busy: isSending,
    editing: codeEditing,
    onEdit: editCodeFile,
    onPickFolder: () => {
      if (workspace !== 'code') changeWorkspace('code');
      void pickCodeFolder();
    },
    onCloseFolder: closeFolder,
  };

  // ---- the wide window's right panel: always its own column beside the chat (1024 and wider), never over the thread
  const panelDocked = wide;
  // over the thread it opens only when asked (it would cover the chat); docked, it also opens by itself for Code work
  const sessionPanelOpen = panelDocked ? panelShown : panelChoice === true;
  // a reply's Sources take the panel while they are open (phones keep their sheet)
  const rightPanelOpen = wide && (sourcesShown !== null || sessionPanelOpen);
  const closeRightPanel = () => {
    setSourcesShown(null);
    setPanelShown(false);
  };
  function toggleRightPanel() {
    if (rightPanelOpen) closeRightPanel();
    else setPanelShown(true);
  }
  // another chat's sources never stay open
  const [sourcesChat, setSourcesChat] = useState(activeConversationId);
  if (sourcesChat !== activeConversationId) {
    setSourcesChat(activeConversationId);
    setSourcesShown(null);
  }

  useAppShortcuts(screenFocused, {
    // the chat search in the sidebar (the drawer on narrow windows, opening a collapsed sidebar), with the cursor in it
    search: () => {
      if (window.innerWidth >= 1024) {
        openSearchPalette();
        return;
      }
      setShowProjects(false);
      setSearchOpen(true);
      setDrawerOpen(true);
      setTimeout(() => searchInputRef.current?.focus(), 0);
    },
    toggleSidebar: () => {
      if (window.innerWidth < 1024) setDrawerOpen((open) => !open);
      else setSidebarCollapsed((collapsed) => !collapsed);
    },
    togglePanel: toggleSide,
    chat: () => changeWorkspace('chat'),
    code: () => changeWorkspace('code'),
    settings: () => chooseNavigation('Settings'),
    newChat: () => chooseNavigation('New chat'),
    // not while voice mode or the sliding panel (which Escape closes) is on top
    stop: () => {
      if (!isSending || voiceModeOpen || (rightPanelOpen && !panelDocked)) return false;
      stopReply();
      return true;
    },
  });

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

  // the open project, under the top bar: tap to edit it, ✕ to leave it
  const projectBanner = activeProject ? (
    <ProjectBanner
      name={activeProject.name}
      hasInstructions={!!activeProject.instructions}
      onEdit={() => openProjectEditor(activeProject)}
      onLeave={() => enterProject(null)}
      folderIcon={icon('folder', '▱', colors.accentText, 15)}
      closeIcon={icon('xmark', '×', colors.secondaryText, 13)}
    />
  ) : null;

  // the title in the top bar: the chat's, the project's, or the side's name
  const openChat =
    hasConversation && activeConversationId && !incognitoMode ? chatHistory.conversations.find((item) => item.id === activeConversationId) : undefined;
  const screenTitle = incognitoMode
    ? 'Temporary chat'
    : (hasConversation && openChat?.title) || (activeProject ? activeProject.name : wide ? 'New chat' : workspace === 'code' ? 'Jarvis Code' : 'Jarvis');
  // the wide window's right panel: a reply's Sources while they are open, otherwise the Session panel (the folder,
  // its files to edit yourself, and what changed)
  const rightPanel = (mode: 'docked' | 'over') => (
    <RightPanel
      mode={mode}
      width={canHover ? paneWidths.panel : PANEL_RANGE.initial}
      resizable={canHover}
      onResize={paneWidths.setPanel}
      onClose={closeRightPanel}
      reduceMotion={reduceMotion}>
      {sourcesShown !== null ? (
        <SourcesPanel sources={sourcesShown} onClose={() => setSourcesShown(null)} />
      ) : (
        <CodePanel {...codeSideProps} fill onClose={closeRightPanel} />
      )}
    </RightPanel>
  );
  const openDrawer = () => {
    Keyboard.dismiss();
    setShowAllChats(false);
    setShowProjects(false);
    setDrawerOpen(true);
    void chatHistory.refresh();
    void projectStore.refresh();
  };

  return (
    <View
      style={[
        styles.screen,
        wide && styles.wideScreen,
        seeThrough ? null : { backgroundColor: colors.background, experimental_backgroundImage: colors.glow },
      ]}>
      {/* dot-grid paper behind the chat (the sidebar covers it with its own colour; in a see-through window it is drawn
          in the thread's own column instead) */}
      {seeThrough ? null : <DotGrid />}
      <Head>
        <title>{incognitoMode ? 'Temporary chat · JarvisAI' : activeProject ? `${activeProject.name} · JarvisAI` : 'JarvisAI'}</title>
      </Head>
      {wide && sidebarCollapsed ? (
        <SidebarRail
          workspace={workspace}
          onWorkspace={changeWorkspace}
          onExpand={() => setSidebarCollapsed(false)}
          newChatLabel={workspace === 'code' ? 'New code chat' : 'New chat'}
          onNewChat={() => chooseNavigation('New chat')}
          onSearch={openSearchPalette}
          onProjects={openSidebarProjects}
          onLibrary={() => chooseNavigation('Library')}
          topInset={insets.top}
          bottomInset={insets.bottom}
          windowButtons={windowButtons}
          seeThrough={seeThrough}
        />
      ) : wide ? (
        // the sidebar a step darker than the chat, with a hairline at most between them
        <View
          style={[
            styles.sidebar,
            {
              width: canHover ? Math.max(paneWidths.sidebar, sidebarMin) : touchSidebarWidth,
              backgroundColor: seeThrough ? 'transparent' : colors.sidebar,
              borderRightColor: colors.border,
              paddingTop: insets.top + 4,
              paddingBottom: Math.max(insets.bottom, 8),
            },
            seeThrough ? null : glassSurface(glass, colors.sidebar, dark, 'strong'),
          ]}>
          {seeThrough ? null : <GlassBackdrop mode={glass} dark={dark} />}
          <Sidebar {...sidebarProps} windowButtons={windowButtons} onCollapse={() => setSidebarCollapsed(true)} />
          {canHover ? (
            <ResizeHandle
              label="Resize the sidebar"
              value={Math.max(paneWidths.sidebar, sidebarMin)}
              min={sidebarMin}
              max={SIDEBAR_RANGE.max}
              initial={SIDEBAR_RANGE.initial}
              onChange={paneWidths.setSidebar}
              edge="right"
            />
          ) : null}
        </View>
      ) : null}
      <KeyboardAvoidingView
        style={[styles.screen, seeThrough && { backgroundColor: colors.background, experimental_backgroundImage: colors.glow }]}
        // "padding" on both platforms: Android apps are edge-to-edge, so only padding lifts the composer
        behavior="padding"
        // an iPhone's keyboard covers the home bar, so the message box needs no room for that bar while you type
        keyboardVerticalOffset={Platform.OS === 'ios' ? 12 - Math.max(insets.bottom, 12) : 0}>
        {seeThrough ? <DotGrid /> : null}
        {floatingBar ? (
          // phones and tablets in portrait: [☰] · the title with the model under it · [⋯] [✎], floating over the thread
          <PhoneTopBar
            topInset={insets.top}
            // phones: a new chat has no name in the top bar (no "Jarvis" / "Jarvis Code"); a saved chat shows its title
            title={screenTitle === 'Jarvis' || screenTitle === 'Jarvis Code' ? '' : screenTitle}
            // the model ("Auto ⌄") is in the message box, beside the microphone
            showModel={false}
            codeStatus={codeStatus}
            renderIcon={icon}
            onOpenDrawer={openDrawer}
            sessionInfo={codeSideAvailable ? { open: sideOpen, onPress: () => showSide(sideTab) } : undefined}
            // in a saved chat the ⋯ menu takes its place; a temporary chat keeps it, to turn it off again
            incognito={!hasConversation || incognitoMode ? { on: incognitoMode, onToggle: toggleIncognito } : undefined}
            onChatActions={openChat ? () => setChatActions({ id: openChat.id, title: openChat.title, projectId: openChat.projectId ?? null }) : undefined}
            onNewChat={() => chooseNavigation('New chat')}
            newChatLabel={workspace === 'code' ? 'New code chat' : 'New chat'}
            onHeight={setPhoneBarHeight}>
            {projectBanner}
          </PhoneTopBar>
        ) : (
          // wide windows: the title bar over the thread
          <DesktopTitleBar
            topInset={insets.top}
            title={screenTitle}
            onRename={openChat ? () => setChatActions({ id: openChat.id, title: openChat.title, projectId: openChat.projectId ?? null, startAt: 'rename' }) : undefined}
            onChatActions={openChat ? () => setChatActions({ id: openChat.id, title: openChat.title, projectId: openChat.projectId ?? null }) : undefined}
            codeStatus={codeStatus}
            panel={{ open: rightPanelOpen, onToggle: toggleRightPanel }}
            incognito={{ on: incognitoMode, onToggle: toggleIncognito }}
            onNewChat={() => chooseNavigation('New chat')}
            newChatLabel={workspace === 'code' ? 'New code chat' : 'New chat'}
            newChatShortcut={canUseNewChatShortcut() ? shortcutLabel('N') : undefined}
            windowDrag={windowButtons}
            // the window buttons reach past the closed sidebar's rail into the bar
            leadingInset={windowButtons && sidebarCollapsed ? TRAFFIC_LIGHTS_INSET - RAIL_WIDTH : 0}>
            {projectBanner}
          </DesktopTitleBar>
        )}

        {hasConversation ? (
          // only the messages near the screen are drawn, so long chats stay light
          <FlatList
            ref={messageListRef}
            data={activeMessages}
            keyExtractor={(_, index) => `${incognitoMode ? 'incognito' : 'regular'}-${index}`}
            extraData={[copiedReplyKey, hoveredReply, canHover, narrowThread, dark, savedReplies, activeConversationId, pinnedIndex, expandedThoughts]}
            initialNumToRender={12}
            maxToRenderPerBatch={8}
            windowSize={11}
            style={styles.contentScroll}
            // the web: the thread is a log that screen readers follow politely as messages arrive; busy while a reply
            // streams in, so it is read once it's written rather than word by word
            {...(Platform.OS === 'web'
              ? { role: 'log' as const, 'aria-live': 'polite' as const, 'aria-label': 'Conversation', 'aria-busy': isSending }
              : {})}
            onLayout={(event) => setListHeight(event.nativeEvent.layout.height)}
            contentContainerStyle={[
              styles.contentContainer,
              styles.chatContentContainer,
              styles.messageList,
              { maxWidth: threadColumn + threadPad * 2, paddingHorizontal: threadPad, paddingTop: threadTop },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(event) => {
              const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
              const fromEnd = contentSize.height - layoutMeasurement.height - contentOffset.y;
              atThreadEnd.current = fromEnd < 48;
              const far = fromEnd > 160;
              setShowJump((current) => (current === far ? current : far));
            }}
            onScrollToIndexFailed={() => messageListRef.current?.scrollToEnd({ animated: false })}
            onContentSizeChange={() => {
              if (jumpToLatest.current) messageListRef.current?.scrollToEnd({ animated: false });
              // a reply being written is followed only while you are at the end of the chat (scrolled up, it stays put),
              // and not while your new message is being placed at the top
              else if (isSending && atThreadEnd.current && pinSpace === 0 && Date.now() >= pinScrollUntil.current)
                messageListRef.current?.scrollToEnd({ animated: false });
              keepPinnedMessageOnTop();
            }}
            ListFooterComponent={
              <>
                <View style={styles.liveReply} onLayout={(event) => pinnedIndex !== null && measurePinned('live', event.nativeEvent.layout.height)}>
                {isSending && codeLive ? (
                  // a Jarvis Code task working in your folder: each step as it happens, then Jarvis's reply
                  <View style={styles.replyBlocks}>
                    <CodeWorkView work={codeLive.work} dark={dark} live onAnswer={answerChange} onAlwaysAllow={alwaysAllow} />
                    {codeLive.reply ? (
                      <View style={styles.replyText}>
                        <AssistantMarkdown content={codeLive.reply} dark={dark} textColor={colors.primaryText} accent={colors.accent} border={colors.border} />
                      </View>
                    ) : null}
                  </View>
                ) : null}
                {isSending && !codeLive && liveReply?.run ? (
                  <PlanCard run={liveReply.run} sources={liveReply.sources} dark={dark} reduceMotion={reduceMotion} />
                ) : null}
                {codeLive ? null : isSending && liveReply?.answer ? (
                  // same as a finished reply: no bubble, the full width of the column
                  <View style={styles.replyText}>
                    <AssistantMarkdown content={liveReply.answer} sources={liveReply.sources} dark={dark} textColor={colors.primaryText} accent={colors.accent} border={colors.border} />
                  </View>
                ) : isSending && !liveReply?.run ? (
                  <ThinkingIndicator since={replyState?.live?.since} reduceMotion={reduceMotion} modelLabel={liveModelLabel} thinking={liveReply?.thinking} activity={liveReply?.activity} />
                ) : isSending && liveReply?.run?.steps.every((step) => step.status !== 'queued' && step.status !== 'active') ? (
                  // every step is done: the answer is being written from what they found
                  <ThinkingIndicator reduceMotion={reduceMotion} modelLabel={liveModelLabel} activity="Writing the answer" />
                ) : null}
                {replyFailure ? <Text accessibilityRole="alert" style={[styles.chatError, { color: colors.error }]}>{replyFailure}</Text> : null}
                {replyFailure && activeMessages.at(-1)?.role === 'user' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Retry: ask Jarvis again"
                    onPress={() => void sendMessage(undefined, true)}
                    style={(state) => [styles.retryButton, { borderColor: colors.border, backgroundColor: isHovered(state) ? colors.accentSoft : colors.surfaceElevated }, state.pressed && styles.pressed]}>
                    <Text style={[styles.retryLabel, { color: colors.primaryText }]}>Retry</Text>
                  </Pressable>
                ) : null}
                {chatError ? <Text accessibilityRole="alert" style={[styles.chatError, { color: colors.error }]}>{chatError}</Text> : null}
                {modelNotice && !isSending ? <Text style={[styles.chatError, { color: colors.secondaryText }]}>{modelNotice}</Text> : null}
                {commandNote && !isSending ? <SystemNote text={commandNote} /> : null}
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
                  const saveKey = !incognitoMode && activeConversationId ? replySourceKey(activeConversationId, index) : null;
                  const replyActions: MessageSheetActions = {
                    onCopy: () => void copyReply(replyKey, turn.run?.updates.length ? researchReplyText(turn.run, turn.content) : turn.content),
                    saved: saveKey ? savedReplies.isSaved(saveKey) : undefined,
                    onToggleSaved: saveKey ? () => toggleSavedReply(index, turn.content) : undefined,
                    onShare: () => void shareReply(turn.content),
                    onBranch: () => branchFromReply(index),
                    onSearchWeb: () => void searchWebForReply(turn.content),
                  };
                  const replyLayout =
                    index === (pinnedIndex ?? -2) + 1 ? (event: LayoutChangeEvent) => measurePinned('reply', event.nativeEvent.layout.height) : undefined;
                  const replyStyle = [styles.replyBlocks, index > 0 && { marginTop: REPLY_GAP }];
                  const replyBody = (
                    <>
                      {turn.thinking ? (
                        <ThinkingRow
                          thinking={turn.thinking}
                          thoughtMs={turn.thoughtMs}
                          expanded={expandedThoughts.has(index)}
                          onToggle={() =>
                            setExpandedThoughts((current) => {
                              const next = new Set(current);
                              if (next.has(index)) next.delete(index);
                              else next.add(index);
                              return next;
                            })
                          }
                        />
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
                      <View style={styles.replyText}>
                        {turn.run ? (
                          // a research answer sits apart from its steps, so it gets a Copy of its own, at its top right
                          <View style={styles.answerBoxActions}>
                            <ReplyActionButton
                              label={answerCopied ? 'Copied' : 'Copy the answer'}
                              tipSide="left"
                              onPress={() => void copyReply(`${replyKey}-answer`, turn.content)}>
                              <ReplyIcon name={answerCopied ? 'check' : 'copy'} size={16} color={answerCopied ? colors.primaryText : colors.secondaryText} />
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
                          compact={narrowThread}
                          canUndo={undoable(madeChanges(turn.work)).length > 0}
                          onUndo={async () => {
                            await undoReply(index);
                          }}
                          onKeep={() => {
                            keepChanges(madeChanges(turn.work!));
                            setKeptCount((count) => count + 1);
                          }}
                          onOpenFile={codeActive && codeFolder ? (path) => showSide('files', path) : undefined}
                          onViewChanges={() => showSide('changes')}
                          // a plan can be carried out from the latest reply, while its folder is open
                          onPlanChoice={
                            index === activeMessages.length - 1 && !isSending && codeActive && codeFolder && ranHere(turn.work, codeFolder) ? carryOutPlan : undefined
                          }
                        />
                      ) : null}
                      {turn.content && turn.sources?.length ? <SourcesButton sources={turn.sources} onPress={() => setSourcesShown(turn.sources ?? null)} /> : null}
                      {turn.content && (!longPressReplies || index === lastReplyIndex) ? (
                        // a research reply's Copy takes its step updates too; the answer has its own Copy for the answer alone.
                        // Phones: only under the latest reply; a long press on any reply opens the same actions as a sheet
                        <MessageActions
                          hidden={canHover && hoveredReply !== index && index !== lastReplyIndex}
                          copied={copied}
                          onCopy={replyActions.onCopy}
                          saved={replyActions.saved}
                          onToggleSaved={replyActions.onToggleSaved}
                          onShare={replyActions.onShare}
                          onBranch={replyActions.onBranch}
                          onSearchWeb={replyActions.onSearchWeb}
                        />
                      ) : null}
                    </>
                  );
                  // a reply: no bubble, the column's full width, its blocks 12 points apart
                  return longPressReplies && turn.content ? (
                    // phones: a long press opens the reply's actions (the reply itself isn't a button to screen readers)
                    <Pressable
                      key={messageKey}
                      accessible={false}
                      delayLongPress={350}
                      onLongPress={() => setMessageSheet(replyActions)}
                      onLayout={replyLayout}
                      style={replyStyle}>
                      {replyBody}
                    </Pressable>
                  ) : (
                    <View
                      key={messageKey}
                      onLayout={replyLayout}
                      onPointerEnter={() => setHoveredReply(index)}
                      onPointerLeave={() => setHoveredReply((current) => (current === index ? null : current))}
                      style={replyStyle}>
                      {replyBody}
                    </View>
                  );
                }

                return (
                  <View
                    key={messageKey}
                    onLayout={index === pinnedIndex ? (event) => measurePinned('user', event.nativeEvent.layout.height) : undefined}
                    style={index > 0 && { marginTop: USER_GAP }}>
                    <UserMessage content={turn.content} attachments={turn.attachments} narrow={narrowThread} />
                  </View>
                );
            }}
          />
        ) : (
          <ScrollView
            style={styles.contentScroll}
            contentContainerStyle={[
              styles.contentContainer,
              styles.homeContentContainer,
              floatingBar && { paddingTop: phoneBarHeight },
              wide && { paddingHorizontal: threadPad },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <View style={styles.heroArea}>
              <HomeHero
                pip={pip}
                phone={narrowThread}
                desktop={wide}
                width={Math.min(width - 32, 520)}
                incognito={incognitoMode}
                online={isOnline}
                workspace={workspace}
                greeting={greeting(dayPart, firstName)}
                onReload={reloadJarvis}
                reloadIcon={icon('wifi.slash', '⚠', colors.primaryText, 16)}
                codeNote={
                  <HomeCodeNote wide={wide} folderName={codeActive ? (codeFolder?.name ?? null) : undefined} onPickFolder={() => void pickCodeFolder()} />
                }
              />
              {centerComposer ? (
                <View style={[styles.centeredComposer, { maxWidth: threadColumn }]}>
                  {composerBox}
                  {composerFooter}
                </View>
              ) : null}
            </View>
          </ScrollView>
        )}

        <View
          style={[
            styles.composerArea,
            {
              // wide windows: the message box sits low, with only its footer line under it
              paddingBottom: wide ? Math.max(insets.bottom, 4) + 4 : Math.max(insets.bottom, 12) + 8,
              paddingHorizontal: threadPad,
              backgroundColor: colors.background,
            },
          ]}>
          {hasConversation ? <ThreadFade /> : null}
          {hasConversation && showJump ? (
            <JumpToLatest
              size={narrowThread ? 40 : 36}
              onPress={() => {
                atThreadEnd.current = true;
                setShowJump(false);
                messageListRef.current?.scrollToEnd({ animated: !reduceMotion });
              }}
            />
          ) : null}
          {workspace === 'code' && hydrated && !folderSupported && !isDesktopApp() && activeMessages.some((turn) => turn.work) ? (
            // this device can't open a project folder, so the chat stays readable but the work continues elsewhere
            <Text style={[styles.codeElsewhereNote, wide && styles.wideColumn, { color: colors.secondaryText, borderColor: colors.border }]}>
              Open this chat in Chrome or Edge on a computer, the desktop app or the terminal to keep coding.
            </Text>
          ) : null}
          {centerComposer ? null : composerBox}
          {chatError && !hasConversation ? <Text accessibilityRole="alert" style={[styles.chatError, { color: colors.error }]}>{chatError}</Text> : null}
          {commandNote && !hasConversation ? (
            <View style={styles.emptyNote}>
              <SystemNote text={commandNote} />
            </View>
          ) : null}
          {centerComposer ? null : composerFooter}
        </View>
        {rightPanelOpen && !panelDocked ? rightPanel('over') : null}
      </KeyboardAvoidingView>
      {rightPanelOpen && panelDocked ? rightPanel('docked') : null}
      {codeSideAvailable && !wide ? (
        <SessionInfoSheet {...codeSideProps} visible={sideOpen} tab={sideTab} onTab={setSideTab} onClose={() => setSideOpen(false)} />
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
        key={chatActions ? `${chatActions.id}-${chatActions.startAt ?? 'menu'}` : 'none'}
        chat={chatActions}
        sheet={narrowThread}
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

      <MessageActionsSheet actions={messageSheet} onClose={() => setMessageSheet(null)} />

      {/* wide windows: Cmd/Ctrl+K and the sidebar's Search, over the app (the same chats the sidebar lists) */}
      {paletteOpen && wide ? (
        <SearchPalette
          chats={visibleConversations}
          onClose={() => setPaletteOpen(false)}
          onOpen={(id) => {
            const conversation = visibleConversations.find((item) => item.id === id);
            if (conversation) openConversation(conversation);
          }}
        />
      ) : null}

      {/* phones and narrow windows: a reply's sources as a sheet (wide windows show them in the right panel) */}
      <SourcesSheet sources={sourcesShown ?? []} visible={sourcesShown !== null && !wide} wide={false} onClose={() => setSourcesShown(null)} />

      {/* phones: the "/" commands as a sheet to search, from + → Commands or /help */}
      <CommandSheet visible={slash.sheetOpen} onClose={slash.closeSheet} itemsFor={slash.itemsFor} onPick={slash.pickFromSheet} />

      {voiceModeOpen ? (
        <VoiceModeOverlay
          reduceMotion={reduceMotion}
          temporary={incognitoMode}
          onSubmit={(text) => sendMessage(text)}
          toSpeech={markdownToPlainText}
          onClose={() => setVoiceModeOpen(false)}
        />
      ) : null}

      {wide ? null : (
        <SidebarDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          reduceMotion={reduceMotion}
          topInset={insets.top}
          bottomInset={insets.bottom}
          dismissable={!chatActions && !projectDraft}>
          <Sidebar {...sidebarProps} drawer onCollapse={() => setDrawerOpen(false)} />
        </SidebarDrawer>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  contentScroll: { flex: 1 },
  contentContainer: { flexGrow: 1, justifyContent: 'flex-start', paddingHorizontal: 16, paddingTop: 0, paddingBottom: 20 },
  homeContentContainer: { justifyContent: 'center', paddingBottom: 12 },
  chatContentContainer: { justifyContent: 'flex-start', paddingBottom: THREAD_BOTTOM },
  messageList: { width: '100%', alignSelf: 'center' },
  // a reply's parts (thinking, research or code work, the answer, cards, actions), 12 points apart
  replyBlocks: { width: '100%', alignItems: 'stretch', gap: 12 },
  // the answer's last paragraph keeps its 12-point margin; the thread's gap already spaces what follows
  replyText: { width: '100%', marginBottom: -12 },
  // what is being written now, 20 points under your message (measured with it, for the pinned message)
  liveReply: { paddingTop: REPLY_GAP, gap: 12 },
  // a research answer's own Copy, at the top right of its column, the answer starting just under it
  answerBoxActions: { flexDirection: 'row', justifyContent: 'flex-end', marginRight: -2, marginBottom: -6, zIndex: 2 },
  chatError: { fontFamily: FONT.regular, width: '100%', maxWidth: 560, alignSelf: 'center', fontSize: 12, lineHeight: 18, paddingHorizontal: 8 },
  emptyNote: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 8 },
  retryButton: { alignSelf: 'center', minHeight: 36, borderRadius: 18, borderWidth: 1, paddingHorizontal: 16, justifyContent: 'center', marginTop: 8 },
  retryLabel: { fontFamily: FONT.medium, fontSize: 13 },
  runAway: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 4 },
  runAwayText: { flexShrink: 1, fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  composerArea: { width: '100%', paddingHorizontal: 16, paddingTop: 12, alignItems: 'center', gap: 9, zIndex: 2 },
  disclaimer: { fontFamily: FONT.regular, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  pressed: { opacity: 0.68 },
  wideScreen: { flexDirection: 'row' },
  sidebar: { borderRightWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  recordingWave: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 6 },
  recordingTime: { fontFamily: FONT.medium, fontSize: 13, fontVariant: ['tabular-nums'] },
  wideColumn: { maxWidth: 760 },
  centeredComposer: { width: '100%', alignItems: 'center', gap: 8, marginTop: 24 },
  codeElsewhereNote: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, textAlign: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8, alignSelf: 'center' },
  heroArea: { width: '100%', alignItems: 'center', paddingTop: 8 },
});
