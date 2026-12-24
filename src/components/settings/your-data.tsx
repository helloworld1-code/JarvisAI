import { useState } from 'react';
import { Platform, Share } from 'react-native';

import { appAlert } from '@/components/app-dialog';
import { Button } from '@/components/ui/button';
import { deleteAllHistory, fetchRemoteHistory } from '@/lib/chat-history';

import { SettingsBlock, SettingsNote, SettingsRow, SettingsSection, useSettingsCompact } from './settings-section';

/** Your data → what is kept where, export every chat as a JSON file, or delete them all */
export function YourData({ userId }: { userId: string | null }) {
  const compact = useSettingsCompact();
  const [exporting, setExporting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const buttonSize = compact ? 'lg' : 'md';

  const exportChats = async () => {
    if (!userId) return;
    setExporting(true);
    setNote(null);
    try {
      const chats = await fetchRemoteHistory(userId);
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
    appAlert(
      'Delete all chats?',
      'This permanently deletes every chat in your account, on every device. Projects and the Library stay. It can’t be undone.',
      [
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
              // in a window of its own: you may have left Settings by now
              .catch((error: unknown) => appAlert('Your chats were not deleted', error instanceof Error ? error.message : 'Please try again.'))
              .finally(() => setClearing(false));
          },
        },
      ],
    );

  return (
    <SettingsSection title="Your data">
      <SettingsBlock>
        <SettingsNote>
          Chats, projects and the Library are saved to your account and on this device. Temporary chats are never saved. Messages are sent to the AI
          service for replies, and voice to Groq for transcription. Your chats are not used to train models.
        </SettingsNote>
      </SettingsBlock>
      <SettingsRow label="Export all chats" description="A JSON file with every chat's title and messages.">
        <Button label="Export" size={buttonSize} fullWidth={compact} loading={exporting} onPress={() => void exportChats()} />
      </SettingsRow>
      <SettingsRow label="Delete all chats" description="On every device. Projects and the Library stay.">
        <Button
          label="Delete all chats"
          variant="destructive"
          size={buttonSize}
          fullWidth={compact}
          loading={clearing}
          disabled={!userId}
          accessibilityHint="Permanently deletes every chat in your account"
          onPress={confirmDeleteAll}
        />
      </SettingsRow>
      {note ? (
        <SettingsBlock>
          <SettingsNote alert tone={note.error ? 'error' : 'success'}>
            {note.text}
          </SettingsNote>
        </SettingsBlock>
      ) : null}
    </SettingsSection>
  );
}
