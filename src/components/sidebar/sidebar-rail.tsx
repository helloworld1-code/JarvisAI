import { FolderKanban, Library, PanelLeftOpen, Plus, Search, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AccountMenu } from '@/components/account-menu';
import { WorkspaceSwitch } from '@/components/chat/workspace-switch';
import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { DataView } from '@/components/loading/data-view';
import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { OVERLAY_TITLE_BAR, dragRegion } from '@/hooks/use-desktop-chrome';
import type { Workspace } from '@/lib/chat-history';
import { FONT, usePipColors } from '@/theme/pip';

import { RAIL_WIDTH, shortcutLabel } from './sidebar-metrics';

/** The label (and shortcut) beside a rail button, shown to its right on hover or keyboard focus */
export function RailTooltip({ label, shortcut }: { label: string; shortcut?: string }) {
  const c = usePipColors();
  return (
    <View pointerEvents="none" style={[styles.tooltip, { backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow }]}>
      <Text numberOfLines={1} style={[styles.tooltipLabel, { color: c.ink }]}>
        {label}
      </Text>
      {shortcut ? <Text style={[styles.tooltipShortcut, { color: c.muted }]}>{shortcut}</Text> : null}
    </View>
  );
}

function RailButton({
  label,
  shortcut,
  icon: Icon,
  renderIcon,
  selected = false,
  onPress,
}: {
  label: string;
  shortcut?: string;
  icon?: LucideIcon;
  renderIcon?: () => ReactNode;
  selected?: boolean;
  onPress: () => void;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <View style={styles.buttonWrap}>
      <Pressable
        role="button"
        aria-label={shortcut ? `${label} (${shortcut})` : label}
        aria-selected={selected}
        onPress={onPress}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        style={({ pressed }) => [
          styles.button,
          hovered && { backgroundColor: c.rim },
          (selected || pressed) && { backgroundColor: c.field },
          focusVisible && focusRingStyle(c.ink),
        ]}>
        {renderIcon ? renderIcon() : Icon ? <Icon size={18} color={c.ink} strokeWidth={1.75} /> : null}
      </Pressable>
      {hovered || focusVisible ? <RailTooltip label={label} shortcut={shortcut} /> : null}
    </View>
  );
}

type Props = {
  workspace: Workspace;
  onWorkspace: (next: Workspace) => void;
  onExpand: () => void;
  newChatLabel: string;
  onNewChat: () => void;
  onSearch: () => void;
  onProjects: () => void;
  onLibrary: () => void;
  topInset: number;
  bottomInset: number;
  /** the macOS desktop app: an empty band at the top for the window buttons, to drag the window by */
  windowButtons?: boolean;
  /** the desktop app's see-through window: the window's material shows behind the rail */
  seeThrough?: boolean;
};

/**
 * The collapsed sidebar: a 56-point column of icon buttons (open sidebar, the Chat / Code pair standing upright, new
 * chat, search, projects, library) with your photo at the bottom. Labels show as tooltips to the right; no recents.
 */
export function SidebarRail({
  workspace,
  onWorkspace,
  onExpand,
  newChatLabel,
  onNewChat,
  onSearch,
  onProjects,
  onLibrary,
  topInset,
  bottomInset,
  windowButtons = false,
  seeThrough = false,
}: Props) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  return (
    <View
      role="navigation"
      aria-label="Sidebar"
      style={[
        styles.rail,
        {
          backgroundColor: seeThrough ? 'transparent' : c.sidebar,
          borderRightColor: c.rim,
          paddingTop: windowButtons ? topInset : topInset + 4,
          paddingBottom: Math.max(bottomInset, 12),
        },
        seeThrough ? null : glassSurface(glass, c.sidebar, dark, 'strong'),
        // the tooltips reach over the chat beside the rail
        styles.overflowVisible,
      ]}>
      {seeThrough ? null : <GlassBackdrop mode={glass} dark={dark} />}
      {windowButtons ? <DataView {...dragRegion(true)} style={styles.windowButtons} /> : null}
      <View style={styles.group}>
        <RailButton label="Open sidebar" shortcut={shortcutLabel('B')} icon={PanelLeftOpen} onPress={onExpand} />
        <WorkspaceSwitch vertical value={workspace} onChange={onWorkspace} />
        <View style={styles.gap} />
        <RailButton
          label={newChatLabel}
          onPress={onNewChat}
          renderIcon={() => (
            <View style={[styles.badge, { backgroundColor: c.button }]}>
              <Plus size={16} color={c.buttonText} strokeWidth={2} />
            </View>
          )}
        />
        <RailButton label="Search" shortcut={shortcutLabel('K')} icon={Search} onPress={onSearch} />
        <RailButton label="Projects" icon={FolderKanban} onPress={onProjects} />
        <RailButton label="Library" icon={Library} onPress={onLibrary} />
      </View>
      <View style={styles.spacer} />
      <AccountMenu compact />
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: RAIL_WIDTH, alignItems: 'center', borderRightWidth: StyleSheet.hairlineWidth, zIndex: 20 },
  overflowVisible: { overflow: 'visible' },
  windowButtons: { alignSelf: 'stretch', height: OVERLAY_TITLE_BAR },
  group: { alignItems: 'center', gap: 4 },
  gap: { height: 8 },
  spacer: { flex: 1 },
  buttonWrap: { position: 'relative' },
  button: { width: 40, height: 40, borderRadius: 8, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tooltip: {
    position: 'absolute',
    left: 48,
    top: 6,
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
    zIndex: 30,
  },
  tooltipLabel: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  tooltipShortcut: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
});
