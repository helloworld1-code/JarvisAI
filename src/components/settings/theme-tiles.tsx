import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import type { ThemePreference } from '@/context/appearance-preferences';
import { FONT, PALETTE, usePipColors } from '@/theme/pip';

const CHOICES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

/** Appearance → Theme: System, Light and Dark as tiles with a small picture of each; the chosen one is outlined and checked */
export function ThemeTiles({
  value,
  onChange,
  stretch = false,
}: {
  value: ThemePreference;
  onChange: (next: ThemePreference) => void;
  stretch?: boolean;
}) {
  return (
    <View role="radiogroup" aria-label="Theme" style={styles.tiles}>
      {CHOICES.map((choice) => (
        <Tile
          key={choice.id}
          id={choice.id}
          label={choice.label}
          selected={value === choice.id}
          stretch={stretch}
          onPress={() => onChange(choice.id)}
        />
      ))}
    </View>
  );
}

function Tile({
  id,
  label,
  selected,
  stretch,
  onPress,
}: {
  id: ThemePreference;
  label: string;
  selected: boolean;
  stretch: boolean;
  onPress: () => void;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      role="radio"
      aria-checked={selected}
      aria-label={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.tile,
        stretch && styles.tileStretch,
        { borderColor: selected ? c.ink : hovered ? c.faint : c.fieldRim, backgroundColor: c.field },
        pressed && styles.pressed,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Preview id={id} />
      <View style={styles.caption}>
        <Text style={[styles.label, { color: c.ink }, selected && styles.labelSelected]}>{label}</Text>
        {selected ? <Check size={16} color={c.ink} strokeWidth={1.75} /> : null}
      </View>
    </Pressable>
  );
}

/** A tiny window in the theme's own colours: System is half light, half dark */
function Preview({ id }: { id: ThemePreference }) {
  if (id === 'system') {
    return (
      <View style={[styles.preview, styles.split]} aria-hidden>
        <MiniWindow palette={PALETTE.light} style={styles.half} />
        <MiniWindow palette={PALETTE.dark} style={styles.half} />
      </View>
    );
  }
  return (
    <View style={styles.preview} aria-hidden>
      <MiniWindow palette={id === 'dark' ? PALETTE.dark : PALETTE.light} style={styles.full} />
    </View>
  );
}

function MiniWindow({ palette, style }: { palette: (typeof PALETTE)['light']; style: object }) {
  return (
    <View style={[style, { backgroundColor: palette.page }]}>
      <View style={[styles.miniSidebar, { backgroundColor: palette.sidebar }]} />
      <View style={styles.miniBody}>
        <View style={[styles.miniLine, { backgroundColor: palette.ink, width: '70%' }]} />
        <View style={[styles.miniLine, { backgroundColor: palette.muted, width: '50%' }]} />
        <View style={[styles.miniBox, { backgroundColor: palette.card, borderColor: palette.rim }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: 150, borderWidth: 2, borderRadius: 12, borderCurve: 'continuous', padding: 6, gap: 8 },
  tileStretch: { width: undefined, flex: 1, minWidth: 92 },
  pressed: { transform: [{ scale: 0.98 }] },
  preview: { height: 72, borderRadius: 8, overflow: 'hidden' },
  split: { flexDirection: 'row' },
  half: { flex: 1, flexDirection: 'row' },
  full: { flex: 1, flexDirection: 'row' },
  miniSidebar: { width: '26%' },
  miniBody: { flex: 1, padding: 8, gap: 5, justifyContent: 'flex-end' },
  miniLine: { height: 4, borderRadius: 2, opacity: 0.8 },
  miniBox: { height: 16, borderRadius: 6, borderWidth: 1, marginTop: 2 },
  caption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingBottom: 2, minHeight: 22 },
  label: { fontFamily: FONT.regular, fontSize: 14 },
  labelSelected: { fontFamily: FONT.medium },
});
