import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

import { useCanHover } from './sidebar-metrics';

/** The first row under the sidebar header: a round "+" badge and "New chat" ("New code chat" in Jarvis Code) */
export function NewChatButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = usePipColors();
  const canHover = useCanHover();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      role="button"
      aria-label={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.row,
        { minHeight: canHover ? 40 : 48 },
        hovered && { backgroundColor: c.rim },
        pressed && { backgroundColor: c.field },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <View style={[styles.badge, { backgroundColor: c.button }]}>
        <Plus size={16} color={c.buttonText} strokeWidth={2} />
      </View>
      <Text numberOfLines={1} style={[styles.label, { color: c.ink }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // the badge (24) sits where the 18-point row icons are centred, so the labels line up
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingLeft: 7,
    paddingRight: 10,
    borderRadius: 8,
    borderCurve: 'continuous',
  },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1, fontFamily: FONT.medium, fontSize: 14, lineHeight: 19 },
});
