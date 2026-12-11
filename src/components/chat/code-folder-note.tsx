import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { canOpenCodeWindow, isDesktopApp, openCodeWindow } from '@/lib/desktop-signin';
import { FONT, useHydrated, usePipColors } from '@/theme/pip';

/** The website's Jarvis Code page (public/code/index.html), which edits a folder you pick in the browser */
const CODE_PAGE = '/code/index.html';

/** True in a browser that can let a page edit a folder you pick: Chrome and Edge on a computer */
function browserCanOpenFolder() {
  return Platform.OS === 'web' && typeof window !== 'undefined' && typeof (window as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

function openCodePage() {
  window.open(CODE_PAGE, '_blank', 'noopener');
}

/**
 * Under Jarvis Code's greeting: where Jarvis can work on your project's files. In the Mac and Windows apps (10.1 and
 * later) it opens the Jarvis Code window; on the website in Chrome and Edge, the Jarvis Code page in a new tab. Both
 * edit a folder you pick. Everywhere else, Jarvis Code is a chat.
 */
export function CodeFolderNote() {
  const c = usePipColors();
  // the server-rendered page can't know the browser, so the browser check waits until the page is running
  const hydrated = useHydrated();
  const inApp = canOpenCodeWindow();
  const inBrowser = !inApp && hydrated && !isDesktopApp() && browserCanOpenFolder();

  if (inApp || inBrowser) {
    return (
      <View style={styles.box}>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={
            inApp
              ? 'Opens the Jarvis Code window, where you pick a folder for Jarvis to work in'
              : 'Opens Jarvis Code in a new tab, where you pick a folder for Jarvis to work in'
          }
          onPress={inApp ? openCodeWindow : openCodePage}
          style={({ pressed }) => [styles.button, { backgroundColor: c.button }, pressed && styles.pressed]}>
          <Text style={[styles.buttonText, { color: c.buttonText }]}>Open a project folder</Text>
        </Pressable>
        <Text style={[styles.note, { color: c.muted }]}>
          {inApp
            ? 'Jarvis edits the files there for you. You choose how much it asks first.'
            : 'Opens in a new tab. Jarvis edits the files there for you, and you choose how much it asks first.'}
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
