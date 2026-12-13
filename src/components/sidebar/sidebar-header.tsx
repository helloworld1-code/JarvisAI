import { ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { WorkspaceSwitch } from '@/components/chat/workspace-switch';
import { DataView } from '@/components/loading/data-view';
import { IconButton } from '@/components/ui/icon-button';
import { TRAFFIC_LIGHTS_INSET, dragRegion } from '@/hooks/use-desktop-chrome';
import type { Workspace } from '@/lib/chat-history';

import { shortcutLabel } from './sidebar-metrics';

export type SidebarHistory = { canBack: boolean; canForward: boolean; back: () => void; forward: () => void };

/** The sidebar's collapse button: closes the sidebar to the rail (desktop) or closes the drawer (phones) */
export function CollapseButton({ onPress, drawer = false, expand = false }: { onPress: () => void; drawer?: boolean; expand?: boolean }) {
  const label = drawer ? 'Close menu' : expand ? 'Open sidebar' : 'Close sidebar';
  return (
    <IconButton
      accessibilityLabel={label}
      tooltip={drawer ? label : `${label} (${shortcutLabel('B')})`}
      icon={expand ? PanelLeftOpen : PanelLeftClose}
      size={expand ? 40 : 32}
      onPress={onPress}
    />
  );
}

type Props = {
  /** in the phone drawer, the collapse button closes the drawer */
  drawer?: boolean;
  onCollapse: () => void;
  history: SidebarHistory;
  workspace: Workspace;
  onWorkspace: (next: Workspace) => void;
  /** the macOS desktop app: the row sits beside the window buttons and moves the window when dragged */
  windowButtons?: boolean;
};

/**
 * The sidebar's top row: collapse, back and forward on the left (back and forward move between the chats you opened),
 * and the small Chat / Code pair on the far right. No logo.
 */
export function SidebarHeader({ drawer = false, onCollapse, history, workspace, onWorkspace, windowButtons = false }: Props) {
  return (
    // the sidebar's own 8-point padding is already left of the row
    <DataView {...dragRegion(windowButtons)} style={[styles.row, windowButtons && { paddingLeft: TRAFFIC_LIGHTS_INSET - 8 }]}>
      <View style={styles.left}>
        <CollapseButton drawer={drawer} onPress={onCollapse} />
        <IconButton
          accessibilityLabel="Back"
          tooltip="Back to the previous chat"
          icon={ChevronLeft}
          disabled={!history.canBack}
          onPress={history.back}
        />
        <IconButton
          accessibilityLabel="Forward"
          tooltip="Forward to the next chat"
          icon={ChevronRight}
          disabled={!history.canForward}
          onPress={history.forward}
        />
      </View>
      <WorkspaceSwitch value={workspace} onChange={onWorkspace} />
    </DataView>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  left: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
