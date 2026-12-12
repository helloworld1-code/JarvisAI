import { Folder, Pencil } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

import { useCanHover, useRowHeight } from './sidebar-metrics';
import { SidebarSectionLabel } from './sidebar-section-label';

export type SidebarProject = { id: string; name: string; instructions: string };

type Props = {
  projects: SidebarProject[];
  activeId: string | null;
  /** how many of this side's chats are in a project */
  chatCount: (projectId: string) => number;
  onOpen: (projectId: string) => void;
  onEdit: (project: SidebarProject) => void;
  onNew: () => void;
};

/** The Projects page of the sidebar: your projects (open one, or edit its name and instructions) and New project */
export function ProjectList({ projects, activeId, chatCount, onOpen, onEdit, onNew }: Props) {
  const c = usePipColors();
  return (
    <View>
      <SidebarSectionLabel label={`Projects · ${projects.length}`} action={{ label: 'New project', onPress: onNew }} />
      {projects.length === 0 ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: c.field }]}>
            <Folder size={18} color={c.muted} strokeWidth={1.75} />
          </View>
          <Text style={[styles.emptyTitle, { color: c.ink }]}>No projects yet</Text>
          <Text style={[styles.emptyText, { color: c.muted }]}>Group related chats and give Jarvis instructions for them.</Text>
          <Button label="Create project" variant="primary" onPress={onNew} style={styles.create} />
        </View>
      ) : (
        <View role="list" style={styles.list}>
          {projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              active={project.id === activeId}
              count={chatCount(project.id)}
              onOpen={() => onOpen(project.id)}
              onEdit={() => onEdit(project)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

function ProjectRow({
  project,
  active,
  count,
  onOpen,
  onEdit,
}: {
  project: SidebarProject;
  active: boolean;
  count: number;
  onOpen: () => void;
  onEdit: () => void;
}) {
  const c = usePipColors();
  const height = useRowHeight();
  const canHover = useCanHover();
  const [hovered, setHovered] = useState(false);
  const main = useFocusRing();
  const edit = useFocusRing();
  const showEdit = hovered || main.focusVisible || edit.focusVisible || !canHover;
  const countLabel = count === 1 ? '1 chat' : `${count} chats`;

  return (
    <View
      role="listitem"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={[
        styles.row,
        { minHeight: height },
        hovered && { backgroundColor: c.rim },
        active && { backgroundColor: c.field },
        main.focusVisible && focusRingStyle(c.ink),
      ]}>
      <Pressable
        role="button"
        aria-label={`Open project ${project.name}, ${countLabel}`}
        aria-selected={active}
        onPress={onOpen}
        onFocus={main.onFocus}
        onBlur={main.onBlur}
        style={({ pressed }) => [styles.main, { minHeight: height }, pressed && styles.pressed]}>
        <Folder size={18} color={c.ink} strokeWidth={1.75} />
        <Text numberOfLines={1} style={[styles.name, { color: c.ink, fontFamily: active ? FONT.medium : FONT.regular }]}>
          {project.name}
        </Text>
        {showEdit ? null : <Text style={[styles.count, { color: c.muted }]}>{count}</Text>}
      </Pressable>
      <Pressable
        role="button"
        aria-label={`Edit project ${project.name}`}
        onPress={onEdit}
        onFocus={edit.onFocus}
        onBlur={edit.onBlur}
        hitSlop={canHover ? 6 : 10}
        pointerEvents={showEdit ? 'auto' : 'none'}
        style={({ pressed }) => [
          styles.edit,
          !showEdit && styles.hidden,
          pressed && { backgroundColor: c.rim },
          edit.focusVisible && focusRingStyle(c.ink),
        ]}>
        <Pencil size={14} color={c.ink} strokeWidth={1.75} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  row: { width: '100%', flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderCurve: 'continuous' },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 10, paddingRight: 4 },
  name: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 19 },
  count: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  edit: { width: 24, height: 24, marginRight: 6, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  pressed: { opacity: 0.7 },
  empty: { alignItems: 'center', paddingHorizontal: 12, paddingTop: 20, paddingBottom: 16 },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  emptyTitle: { fontFamily: FONT.medium, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  emptyText: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 4 },
  create: { alignSelf: 'center', marginTop: 14 },
});
