import { Ellipsis, Glasses, PanelRight, SquarePen } from 'lucide-react-native';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CodeStatusPill, type CodeStatus } from '@/components/chat/code-work';
import { DataView } from '@/components/loading/data-view';
import { shortcutLabel } from '@/components/sidebar/sidebar-metrics';
import { focusRingStyle, useFocusRing, useWebTitle } from '@/components/ui/focus-ring';
import { IconButton } from '@/components/ui/icon-button';
import { dragRegion } from '@/hooks/use-desktop-chrome';
import { FONT, usePipColors } from '@/theme/pip';

type Props = {
  topInset: number;
  title: string;
  /** a saved chat: a click on its title renames it */
  onRename?: () => void;
  /** a saved chat: ⋯ opens its actions (Rename, Move to project, Delete) */
  onChatActions?: () => void;
  codeStatus: CodeStatus | null;
  /** the right panel (Session panel, or a reply's Sources): open or not */
  panel: { open: boolean; onToggle: () => void };
  incognito: { on: boolean; onToggle: () => void };
  onNewChat: () => void;
  newChatLabel: string;
  /** the new-chat shortcut, where the page can have it (the desktop app) */
  newChatShortcut?: string;
  /** under the bar: the open project's banner */
  children?: ReactNode;
  /** the macOS desktop app: the bar's empty space moves the window */
  windowDrag?: boolean;
  /** room on the left for the macOS window buttons (when the sidebar is closed to its rail) */
  leadingInset?: number;
};

/**
 * The title bar over the thread in the wide window (1024 and wider), 48 tall: the chat's title (click to rename) · ⋯
 * · Jarvis Code's status · then, on the right, the side panel, incognito and new chat. The sidebar's own header keeps
 * collapse, back, forward and the Chat / Code switch; a collapsed sidebar's rail has the button that opens it.
 */
export function DesktopTitleBar({
  topInset,
  title,
  onRename,
  onChatActions,
  codeStatus,
  panel,
  incognito,
  onNewChat,
  newChatLabel,
  newChatShortcut,
  children,
  windowDrag = false,
  leadingInset = 0,
}: Props) {
  const c = usePipColors();
  return (
    <View style={[styles.safeArea, { paddingTop: topInset }]}>
      <DataView {...dragRegion(windowDrag)} style={[styles.bar, leadingInset > 12 && { paddingLeft: leadingInset }]}>
        <View style={styles.left}>
          {onRename ? (
            <TitleButton title={title} onPress={onRename} />
          ) : (
            <Text numberOfLines={1} style={[styles.plainTitle, styles.titleText, { color: c.ink }]}>
              {title}
            </Text>
          )}
          {onChatActions ? (
            <IconButton accessibilityLabel="Chat actions" tooltip="Rename, move or delete this chat" icon={Ellipsis} onPress={onChatActions} />
          ) : null}
          {codeStatus ? <CodeStatusPill status={codeStatus} /> : null}
        </View>
        <View style={styles.right}>
          <IconButton
            accessibilityLabel="Side panel"
            tooltip={`${panel.open ? 'Hide' : 'Show'} the side panel (${shortcutLabel('.')})`}
            icon={PanelRight}
            selected={panel.open}
            onPress={panel.onToggle}
          />
          <IconButton
            accessibilityLabel={incognito.on ? 'Turn off incognito mode' : 'Turn on incognito mode'}
            tooltip={incognito.on ? 'Incognito is on: this chat is not saved' : 'Incognito: a chat that is not saved'}
            selected={incognito.on}
            // switched on it is a solid ink square, as the circle was
            style={incognito.on ? { backgroundColor: c.button } : undefined}
            renderIcon={(color, size) => <Glasses size={size} color={incognito.on ? c.buttonText : color} strokeWidth={1.75} />}
            onPress={incognito.onToggle}
          />
          <IconButton
            accessibilityLabel={newChatLabel}
            tooltip={newChatShortcut ? `${newChatLabel} (${newChatShortcut})` : newChatLabel}
            icon={SquarePen}
            onPress={onNewChat}
          />
        </View>
      </DataView>
      {children}
    </View>
  );
}

/** The chat's title as a quiet button: hover shows it can be clicked, and a click opens the rename box */
function TitleButton({ title, onPress }: { title: string; onPress: () => void }) {
  const c = usePipColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(ref, 'Rename this chat');
  return (
    <Pressable
      ref={ref}
      role="button"
      aria-label={`${title}. Rename this chat`}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.title,
        (hovered || pressed) && { backgroundColor: c.field },
        pressed && styles.pressed,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Text numberOfLines={1} style={[styles.titleText, { color: c.ink }]}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { width: '100%' },
  bar: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12 },
  left: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { flexShrink: 1, minWidth: 0, height: 32, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 8, borderCurve: 'continuous' },
  plainTitle: { flexShrink: 1, minWidth: 0, paddingHorizontal: 8 },
  titleText: { fontFamily: FONT.medium, fontSize: 15, lineHeight: 20, letterSpacing: -0.2 },
  pressed: { opacity: 0.68 },
});
