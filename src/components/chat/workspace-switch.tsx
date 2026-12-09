import { Pressable, StyleSheet, View, type PressableStateCallbackType } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Workspace } from '@/lib/chat-history';
import { usePipColors } from '@/theme/pip';

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

/** A speech bubble: Jarvis Chat */
function ChatIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 5.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.5L7 21v-3.5H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** </>: Jarvis Code */
function CodeIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 4.5l-3 15" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const OPTIONS: { value: Workspace; label: string; Icon: typeof ChatIcon }[] = [
  { value: 'chat', label: 'Jarvis Chat', Icon: ChatIcon },
  { value: 'code', label: 'Jarvis Code', Icon: CodeIcon },
];

/** The two buttons at the top of the screen that switch between Jarvis Chat and Jarvis Code */
export function WorkspaceSwitch({ value, onChange }: { value: Workspace; onChange: (next: Workspace) => void }) {
  const c = usePipColors();
  return (
    <View accessibilityRole="tablist" style={[styles.track, { backgroundColor: c.field, borderColor: c.rim }]}>
      {OPTIONS.map(({ value: option, label, Icon }) => {
        const selected = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => {
              if (!selected) onChange(option);
            }}
            style={(state) => [
              styles.option,
              selected && [styles.selected, { backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow }],
              !selected && hovered(state) && { opacity: 0.75 },
              state.pressed && { opacity: 0.6 },
            ]}>
            <Icon color={selected ? c.ink : c.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', alignItems: 'center', padding: 3, gap: 2, borderRadius: 14, borderWidth: 1 },
  // 44 pt wide and 36 pt tall inside the 3 pt track: a comfortable target without crowding the header
  option: { width: 44, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  selected: { shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
});
