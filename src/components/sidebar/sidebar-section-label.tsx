import { ChevronDown, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

import { useCanHover } from './sidebar-metrics';

type Props = {
  label: string;
  /** a section that folds: whether it is folded now, and the toggle */
  collapsed?: boolean;
  onToggle?: () => void;
  /** a small text button on the right ("See all", "New project") */
  action?: { label: string; onPress: () => void };
  /** a day heading inside Recents (Today, Yesterday…): less room above it */
  sub?: boolean;
};

/**
 * A heading in the sidebar's list (Recents, Projects, and the day headings): 12-point muted text. A folding section
 * shows its chevron on hover (always on touch screens, and while folded).
 */
export function SidebarSectionLabel({ label, collapsed, onToggle, action, sub = false }: Props) {
  const c = usePipColors();
  const canHover = useCanHover();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const folds = onToggle !== undefined;
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  const showChevron = folds && (collapsed || hovered || focusVisible || !canHover);

  const text = <Text style={[styles.label, { color: c.muted }]}>{label}</Text>;
  return (
    <View style={[styles.wrap, sub ? styles.sub : styles.section]}>
      {folds ? (
        <Pressable
          role="button"
          aria-label={label}
          aria-expanded={!collapsed}
          onPress={onToggle}
          onHoverIn={() => setHovered(true)}
          onHoverOut={() => setHovered(false)}
          onFocus={onFocus}
          onBlur={onBlur}
          hitSlop={{ top: 8, bottom: 8 }}
          style={[styles.toggle, focusVisible && focusRingStyle(c.ink)]}>
          {text}
          {showChevron ? <Chevron size={14} color={c.muted} strokeWidth={1.75} /> : null}
        </Pressable>
      ) : (
        <View role="heading" style={styles.toggle}>
          {text}
        </View>
      )}
      {action ? <SectionAction label={action.label} onPress={action.onPress} /> : null}
    </View>
  );
}

function SectionAction({ label, onPress }: { label: string; onPress: () => void }) {
  const c = usePipColors();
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
      hitSlop={10}
      style={({ pressed }) => [styles.action, (hovered || pressed) && { backgroundColor: c.rim }, focusVisible && focusRingStyle(c.ink)]}>
      <Text style={[styles.actionText, { color: c.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, marginBottom: 6 },
  section: { marginTop: 16 },
  sub: { marginTop: 12 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 18, borderRadius: 4 },
  label: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 16 },
  action: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginRight: -6 },
  actionText: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
});
