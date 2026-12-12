import { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { SourceIcon } from '@/components/chat/source-icon';
import type { CitedSource } from '@/lib/jarvis-chat';
import { FONT, usePipColors } from '@/theme/pip';

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

/**
 * Under an answer that cites the web: up to four site icons (one per site) and how many pages it cites. Opens the
 * list of those pages. Not shown for an answer with no citations.
 */
export function SourcesButton({ sources, onPress }: { sources: CitedSource[]; onPress: () => void }) {
  const c = usePipColors();
  const icons = useMemo(() => {
    const seen = new Set<string>();
    return sources.filter((source) => !seen.has(source.domain) && seen.add(source.domain)).slice(0, 4);
  }, [sources]);
  if (!sources.length) return null;
  const count = sources.length;
  const label = `${count} source${count === 1 ? '' : 's'}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. Show the web pages this answer cites`}
      onPress={onPress}
      hitSlop={Platform.OS === 'web' ? undefined : { top: 6, bottom: 6 }}
      style={(state) => [styles.button, { borderColor: c.rim, backgroundColor: hovered(state) ? c.field : c.card }, state.pressed && styles.pressed]}>
      <View style={styles.stack}>
        {icons.map((source, index) => (
          <View key={source.domain} style={[index > 0 && styles.overlap, { zIndex: icons.length - index }]}>
            <SourceIcon domain={source.domain} faviconUrl={source.faviconUrl} size={18} ring={c.card} />
          </View>
        ))}
      </View>
      <Text style={[styles.label, { color: c.muted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // a 32-point chip (44 points of tap area on phones)
    minHeight: 32,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingLeft: 6,
    paddingRight: 12,
  },
  stack: { flexDirection: 'row', alignItems: 'center' },
  overlap: { marginLeft: -7 },
  label: { fontFamily: FONT.medium, fontSize: 13 },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.85 },
});
