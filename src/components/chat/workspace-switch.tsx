import { Code } from 'lucide-react-native';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { shortcutLabel } from '@/components/sidebar/sidebar-metrics';
import { ChatBubbleIcon } from '@/components/ui/chat-bubble-icon';
import { focusRingStyle, useFocusRing, useWebTitle } from '@/components/ui/focus-ring';
import type { Workspace } from '@/lib/chat-history';
import { usePipColors } from '@/theme/pip';

const OPTIONS: { value: Workspace; label: string; key: string }[] = [
  { value: 'chat', label: 'Jarvis Chat', key: '1' },
  { value: 'code', label: 'Jarvis Code', key: '2' },
];

/**
 * The small Chat / Code pair at the right end of the sidebar header: two icon-only buttons joined like one pill, the
 * side you are on filled. In the collapsed rail it stands upright (`vertical`).
 */
export function WorkspaceSwitch({
  value,
  onChange,
  vertical = false,
}: {
  value: Workspace;
  onChange: (next: Workspace) => void;
  vertical?: boolean;
}) {
  const c = usePipColors();
  return (
    <View
      role="tablist"
      aria-label="Workspace"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      style={[styles.track, vertical && styles.vertical, { backgroundColor: c.field }]}>
      {OPTIONS.map((option) => (
        <SwitchOption
          key={option.value}
          label={option.label}
          shortcut={shortcutLabel(option.key)}
          kind={option.value}
          selected={option.value === value}
          vertical={vertical}
          onPress={() => onChange(option.value)}
        />
      ))}
    </View>
  );
}

function SwitchOption({
  label,
  shortcut,
  kind,
  selected,
  vertical,
  onPress,
}: {
  label: string;
  /** the tooltip's keyboard shortcut (Cmd/Ctrl+1 and 2, on the web) */
  shortcut: string;
  kind: Workspace;
  selected: boolean;
  vertical: boolean;
  onPress: () => void;
}) {
  const c = usePipColors();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(ref, `${label} (${shortcut})`);
  const color = selected || hovered ? c.ink : c.muted;
  // phones: the 24-point buttons still answer taps across 44 points
  const slop = Platform.OS === 'web' ? 2 : vertical ? { left: 8, right: 8, top: 2, bottom: 2 } : { top: 10, bottom: 10, left: 2, right: 2 };

  return (
    <Pressable
      ref={ref}
      role="tab"
      aria-label={label}
      aria-selected={selected}
      onPress={() => {
        if (!selected) onPress();
      }}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      hitSlop={slop}
      style={({ pressed }) => [
        styles.option,
        vertical && styles.optionVertical,
        selected && [styles.selected, { backgroundColor: c.card, shadowColor: c.shadow }],
        pressed && !selected && { backgroundColor: c.rim },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      {kind === 'chat' ? <ChatBubbleIcon color={color} size={16} /> : <Code size={16} color={color} strokeWidth={1.75} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 28 tall in all: two 24-point buttons inside a 2-point track
  track: { flexDirection: 'row', alignItems: 'center', padding: 2, gap: 2, borderRadius: 8, borderCurve: 'continuous' },
  vertical: { flexDirection: 'column' },
  option: { width: 30, height: 24, borderRadius: 6, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  optionVertical: { width: 32, height: 28 },
  selected: { shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
});
