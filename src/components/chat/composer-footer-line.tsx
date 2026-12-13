import { StyleSheet, Text } from 'react-native';

import type { OpenFolder } from '@/lib/code/folder';
import { FONT, usePipColors } from '@/theme/pip';

import { useBranch } from './code-panel';

/**
 * The quiet line under the message box in wide windows. Jarvis Chat: a reminder that Jarvis can be wrong. Jarvis Code
 * with a project folder open: the folder, its git branch when there is one, and the Shift+Tab mode switch.
 */
export function ComposerFooterLine({ folder }: { folder: OpenFolder | null }) {
  const c = usePipColors();
  const branch = useBranch(folder);
  const text = folder
    ? [folder.name, branch, 'Shift+Tab to switch mode'].filter(Boolean).join(' · ')
    : 'Jarvis can make mistakes. Check important info.';
  return (
    <Text numberOfLines={1} style={[styles.line, { color: c.faint }]}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { maxWidth: '100%', fontFamily: FONT.regular, fontSize: 12, lineHeight: 16, textAlign: 'center' },
});
