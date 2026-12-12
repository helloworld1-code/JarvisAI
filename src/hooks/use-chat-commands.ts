import { router } from 'expo-router';

import { appAlert } from '@/components/app-dialog';
import type { CommandSide } from '@/lib/commands';

import { useSlashCommands, type CommandHandlers } from './use-slash-commands';

/** What the chat screen gives the "/" commands to work with: its own actions, and the state that switches them off */
export type ChatCommandContext = {
  message: string;
  setMessage: (text: string) => void;
  focusInput: () => void;
  side: CommandSide;
  narrow: boolean;
  /** a short centered note in the thread saying what a command did */
  note: (text: string) => void;
  onSendMessage: () => void;
  /** sends a message as if typed (for /plan's task) */
  sendText: (text: string) => void;
  busy: boolean;
  temporary: boolean;
  /** the open chat, once it is saved */
  conversation: { id: string; title: string } | null;
  /** the position of the latest reply, if there is one */
  lastReplyIndex: number | null;
  startNewChat: () => void;
  changeWorkspace: (side: CommandSide) => void;
  openVoiceMode: () => void;
  voiceDisabledReason?: string;
  chooseFiles: () => void;
  choosePhotos: () => void;
  attachDisabledReason?: string;
  imagesDisabledReason?: string;
  searchWeb: (query: string) => void;
  /** saves the latest reply to the Library (false: it was there already) */
  saveLastReply: (index: number) => boolean;
  branchFrom: (index: number) => void;
  rename: (id: string, title: string) => void;
  deleteChat: () => void;
  openProjects: () => void;
  /** Jarvis Code: a folder can be opened here (the website in some browsers, the desktop app) */
  folderSupported: boolean;
  folderOpen: boolean;
  pickFolder: () => void;
  setPlanMode: () => void;
  /** the session panel's tabs; null when there's nothing to show */
  showSide: ((tab: 'files' | 'changes') => void) | null;
  /** the latest reply whose changes can still be undone, and how many */
  undoTarget: { index: number; count: number } | null;
  undo: (index: number) => Promise<number>;
};

/**
 * The chat screen's "/" commands: what each one does here and when it's switched off (with the reason shown in the
 * menu), handed to useSlashCommands for the menu itself. Destructive ones (/clear, /delete, /undo) ask first.
 */
export function useChatCommands(context: ChatCommandContext) {
  const {
    note,
    busy,
    temporary,
    conversation,
    lastReplyIndex,
    folderSupported,
    folderOpen,
    undoTarget,
    attachDisabledReason,
    imagesDisabledReason,
    voiceDisabledReason,
  } = context;
  const waitReason = busy ? 'Wait for Jarvis to finish' : undefined;
  const noFolder = folderSupported ? 'Open a project folder first (/open)' : 'Needs a project folder, which can’t be opened here';
  const unsaved = temporary ? 'Temporary chats aren’t saved' : 'Send a message first';

  const handlers: CommandHandlers = {
    voice: () => context.openVoiceMode(),
    file: () => context.chooseFiles(),
    image: () => context.choosePhotos(),
    search: (query) => context.searchWeb(query),
    save: () => {
      if (lastReplyIndex === null) return;
      note(context.saveLastReply(lastReplyIndex) ? 'Saved to Library' : 'Already in your Library');
    },
    library: () => router.push('/library'),
    ...(folderSupported ? { open: () => context.pickFolder() } : {}),
    // the mode chip shows Plan; the task is sent at once
    plan: (task) => {
      context.setPlanMode();
      context.sendText(task);
    },
    ...(context.showSide
      ? {
          files: () => context.showSide?.('files'),
          changes: () => context.showSide?.('changes'),
        }
      : {}),
    undo: () => {
      if (!undoTarget) return;
      const files = undoTarget.count === 1 ? '1 change' : `${undoTarget.count} changes`;
      appAlert('Undo Jarvis’s last changes?', `This puts back the files from ${files}. Files you edited since are left alone.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Undo',
          style: 'destructive',
          onPress: () =>
            void context.undo(undoTarget.index).then((undone) => {
              if (undone) note(undone === 1 ? 'Undid 1 change' : `Undid ${undone} changes`);
            }),
        },
      ]);
    },
    new: () => {
      context.startNewChat();
      note('New chat');
    },
    chat: () => context.changeWorkspace('chat'),
    code: () => context.changeWorkspace('code'),
    branch: () => {
      if (lastReplyIndex === null) return;
      context.branchFrom(lastReplyIndex);
      note('Branched into a new chat');
    },
    rename: (title) => {
      if (!conversation) return;
      context.rename(conversation.id, title);
      note(`Renamed to “${title.trim().slice(0, 200)}”`);
    },
    project: () => context.openProjects(),
    clear: () =>
      appAlert(
        'Clear this chat?',
        temporary ? 'This temporary chat is closed and a new one starts.' : 'A new, empty chat starts. This one stays in your chats.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Clear',
            style: 'destructive',
            onPress: () => {
              context.startNewChat();
              note('Chat cleared');
            },
          },
        ],
      ),
    // asks first (the same dialog as the sidebar's Delete)
    delete: () => context.deleteChat(),
    settings: () => router.push('/settings'),
    theme: () => router.push({ pathname: '/settings', params: { section: 'appearance' } }),
    usage: () => router.push({ pathname: '/settings', params: { section: 'usage' } }),
  };

  const disabled: Partial<Record<string, string | undefined>> = {
    model: folderOpen ? 'With a folder open, Jarvis Code picks its own models' : undefined,
    mode: folderOpen ? undefined : noFolder,
    voice: voiceDisabledReason,
    file: attachDisabledReason,
    image: attachDisabledReason ?? imagesDisabledReason,
    save: temporary ? 'Temporary chats can’t be saved' : lastReplyIndex === null || !conversation ? 'No reply to save yet' : undefined,
    branch: waitReason ?? (lastReplyIndex === null ? 'No reply to branch from yet' : undefined),
    rename: conversation ? undefined : unsaved,
    delete: conversation ? undefined : unsaved,
    open: waitReason,
    plan: folderOpen ? waitReason : noFolder,
    files: folderOpen ? undefined : noFolder,
    undo: waitReason ?? (undoTarget ? undefined : 'Nothing to undo'),
  };

  return useSlashCommands({
    message: context.message,
    setMessage: context.setMessage,
    focusInput: context.focusInput,
    side: context.side,
    narrow: context.narrow,
    handlers,
    disabled,
    onSendMessage: context.onSendMessage,
  });
}
