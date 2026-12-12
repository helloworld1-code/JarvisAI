import { ChevronLeft, Folder, Pencil, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

import { useCanHover, useRowHeight } from './sidebar-metrics';
import { SidebarNavItem } from './sidebar-nav-item';

type Props = {
  name: string;
  /** "Instructions on" when the project has instructions */
  hasInstructions: boolean;
  onAllProjects: () => void;
  /** opens the project's name and instructions */
  onEdit: () => void;
  onNewChat: () => void;
};

/** Inside a project, above its chats: back to All projects, the project's name (opens its settings), and New chat */
export function ProjectHeader({ name, hasInstructions, onAllProjects, onEdit, onNewChat }: Props) {
  const c = usePipColors();
  const height = useRowHeight();
  const canHover = useCanHover();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();

  return (
    <View style={styles.wrap}>
      <SidebarNavItem label="All projects" icon={ChevronLeft} onPress={onAllProjects} />
      <Pressable
        role="button"
        aria-label={`Project ${name}${hasInstructions ? ', instructions on' : ''}. Edit project`}
        onPress={onEdit}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={onFocus}
        onBlur={onBlur}
        style={({ pressed }) => [
          styles.title,
          { minHeight: height + 4 },
          (hovered || pressed) && { backgroundColor: c.rim },
          focusVisible && focusRingStyle(c.ink),
        ]}>
        <Folder size={18} color={c.ink} strokeWidth={1.75} />
        <View style={styles.titleCopy}>
          <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
            {name}
          </Text>
          {hasInstructions ? <Text style={[styles.meta, { color: c.muted }]}>Instructions on</Text> : null}
        </View>
        {hovered || focusVisible || !canHover ? <Pencil size={14} color={c.muted} strokeWidth={1.75} /> : null}
      </Pressable>
      <SidebarNavItem label="New chat" icon={Plus} onPress={onNewChat} accessibilityHint={`Starts a chat in ${name}`} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2, marginTop: 12 },
  title: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderRadius: 8, borderCurve: 'continuous' },
  titleCopy: { flex: 1, minWidth: 0 },
  name: { fontFamily: FONT.semibold, fontSize: 15, lineHeight: 20 },
  meta: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
});
