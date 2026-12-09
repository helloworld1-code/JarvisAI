import { Pressable, StyleSheet, Text, View } from 'react-native';

import { canOpenCodeWindow, isDesktopApp, openCodeWindow } from '@/lib/desktop-signin';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * Under Jarvis Code's greeting: where Jarvis can work on your project's files. In the Mac and Windows apps (10.1 and
 * later) it opens the Jarvis Code window, which edits a folder you pick; everywhere else, Jarvis Code is a chat.
 */
export function CodeFolderNote() {
  const c = usePipColors();

  if (canOpenCodeWindow()) {
    return (
      <View style={styles.box}>
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Opens the Jarvis Code window, where you pick a folder for Jarvis to work in"
          onPress={openCodeWindow}
          style={({ pressed }) => [styles.button, { backgroundColor: c.button }, pressed && styles.pressed]}>
          <Text style={[styles.buttonText, { color: c.buttonText }]}>Open a project folder</Text>
        </Pressable>
        <Text style={[styles.note, { color: c.muted }]}>Jarvis edits the files there for you. You choose how much it asks first.</Text>
      </View>
    );
  }

  return (
    <Text style={[styles.note, { color: c.muted }]}>
      {isDesktopApp()
        ? 'Update the JarvisAI app (Releases on GitHub) to let Jarvis edit the files in a project folder for you.'
        : 'In the JarvisAI app for Mac and Windows, Jarvis Code can also open a project folder and edit the files for you.'}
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
