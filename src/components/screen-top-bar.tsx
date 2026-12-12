import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { GlassButton } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';

type Props = {
  title: string;
  /** the top safe area */
  topInset: number;
  onBack: () => void;
  /** what ‹ says to screen readers ("Go back", "Back to Settings") */
  backLabel?: string;
  /** an action on the right (Edit profile's Save); an empty 44 space keeps the title centred otherwise */
  right?: ReactNode;
};

/**
 * The top bar of a screen pushed over the chat (Settings, Library, Edit profile): ‹ on a glass circle, the title in
 * the middle, and an optional action on the right. The screen's one heading.
 */
export function ScreenTopBar({ title, topInset, onBack, backLabel = 'Go back', right }: Props) {
  const c = usePipColors();
  return (
    <View style={[styles.bar, { paddingTop: topInset + 8 }]}>
      <View style={styles.side}>
        <GlassButton accessibilityLabel={backLabel} hitSlop={6} onPress={onBack}>
          <ChevronLeft size={22} color={c.ink} strokeWidth={1.75} />
        </GlassButton>
      </View>
      <Text role="heading" numberOfLines={1} style={[styles.title, { color: c.ink }]}>
        {title}
      </Text>
      <View style={[styles.side, styles.right]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 60, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  // both sides as wide as the widest action (Save), so the title stays centred
  side: { minWidth: 72, minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  right: { justifyContent: 'flex-end' },
  title: { flex: 1, textAlign: 'center', fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
});
