import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MaterialFallback } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * The open project, under the chat's top bar: its name (tap to edit the project), "Instructions on" when it has
 * instructions, and ✕ to leave it. Glass where it floats on its own; inside the phone's top bar (already a material)
 * it is a plain row, so there's no glass on glass.
 */
export function ProjectBanner({
  name,
  hasInstructions,
  onEdit,
  onLeave,
  folderIcon,
  closeIcon,
}: {
  name: string;
  hasInstructions: boolean;
  onEdit: () => void;
  onLeave: () => void;
  folderIcon: ReactNode;
  closeIcon: ReactNode;
}) {
  const c = usePipColors();
  return (
    <View style={styles.row}>
      <MaterialFallback fill={c.card} style={styles.banner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Project ${name}. Edit project`}
          onPress={onEdit}
          style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
          {folderIcon}
          <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
            {name}
          </Text>
          {hasInstructions ? <Text style={[styles.meta, { color: c.faint }]}>· Instructions on</Text> : null}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Leave project"
          hitSlop={8}
          onPress={onLeave}
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
          {closeIcon}
        </Pressable>
      </MaterialFallback>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', paddingHorizontal: 16, paddingBottom: 6 },
  banner: {
    maxWidth: 360,
    borderWidth: 1,
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
  },
  main: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 13, paddingRight: 4, paddingVertical: 8 },
  name: { fontFamily: FONT.medium, flexShrink: 1, fontSize: 13 },
  meta: { fontFamily: FONT.regular, fontSize: 12 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: 3 },
  pressed: { opacity: 0.68 },
});
