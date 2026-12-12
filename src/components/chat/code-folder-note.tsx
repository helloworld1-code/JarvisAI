import { Pressable, StyleSheet, Text, View } from 'react-native';

import { canUseDesktopFolder } from '@/lib/code/desktop-folder';
import { canOpenCodeWindow, isDesktopApp, openCodeWindow } from '@/lib/desktop-signin';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * Under Jarvis Code's greeting: where Jarvis can work on your project's files. On the website in Chrome and Edge the
 * folder opens right here, in this chat; in the Mac and Windows apps (10.1 and later) the button opens the Jarvis Code
 * window. Everywhere else, Jarvis Code is a chat.
 */
export function CodeFolderNote({
  folderName,
  onPickFolder,
}: {
  /** the open folder's name, null when none is open, or undefined where this browser can't open one */
  folderName?: string | null;
  onPickFolder: () => void;
}) {
  const c = usePipColors();
  // the app from 11.1 opens the folder right here; 10.1 to 11.0 open their separate Jarvis Code window
  const appFolder = canUseDesktopFolder();
  const inApp = canOpenCodeWindow() && !appFolder;

  if (folderName) {
    return (
      <Text style={[styles.note, { color: c.muted }]}>
        {`Working in ${folderName}. Describe what to change, and Jarvis reads and edits the files there.`}
      </Text>
    );
  }

  if (inApp || folderName === null) {
    return (
      <View style={styles.box}>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={
            inApp ? 'Opens the Jarvis Code window, where you pick a folder for Jarvis to work in' : 'Pick a folder for Jarvis to work in, here in this chat'
          }
          onPress={inApp ? openCodeWindow : onPickFolder}
          style={({ pressed }) => [styles.button, { backgroundColor: c.button }, pressed && styles.pressed]}>
          <Text style={[styles.buttonText, { color: c.buttonText }]}>Open a project folder</Text>
        </Pressable>
        <Text style={[styles.note, { color: c.muted }]}>
          {inApp
            ? 'Jarvis edits the files there for you. You choose how much it asks first.'
            : appFolder
              ? 'Jarvis edits the files there for you, right here in the chat. You choose how much Jarvis asks first.'
              : 'Jarvis edits the files there for you, right here in the chat. Your browser asks you to allow it first, and you choose how much Jarvis asks.'}
        </Text>
      </View>
    );
  }

  return (
    <Text style={[styles.note, { color: c.muted }]}>
      {isDesktopApp()
        ? 'Update the JarvisAI app (Releases on GitHub) to let Jarvis edit the files in a project folder for you.'
        : 'In Chrome or Edge on a computer, or in the JarvisAI app for Mac and Windows, Jarvis Code can also open a project folder and edit the files for you.'}
    </Text>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 14, gap: 8, alignItems: 'flex-start' },
  // 44 pt tall: a comfortable target
  button: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: FONT.medium, fontSize: 15 },
  note: { marginTop: 8, fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.7 },
});
