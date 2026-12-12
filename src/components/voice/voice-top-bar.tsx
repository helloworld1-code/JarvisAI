import { AudioLines, X } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/ui/icon-button';
import { FONT, usePipColors } from '@/theme/pip';

type VoiceTopBarProps = {
  title: string;
  onClose: () => void;
  /** e.g. "American English · Balanced", read out on the voice button */
  voiceSummary: string;
  onChooseVoice: () => void;
};

/** Voice mode's top bar: close on the left, the title in the middle, Jarvis's voice on the right */
export function VoiceTopBar({ title, onClose, voiceSummary, onChooseVoice }: VoiceTopBarProps) {
  const c = usePipColors();
  return (
    <View style={styles.bar}>
      <IconButton accessibilityLabel="Close voice mode" icon={X} size={40} onPress={onClose} />
      <Text role="heading" numberOfLines={1} style={[styles.title, { color: c.ink }]}>
        {title}
      </Text>
      <IconButton
        accessibilityLabel={`Jarvis's voice: ${voiceSummary}. Change voice`}
        tooltip={`Voice: ${voiceSummary}`}
        icon={AudioLines}
        size={40}
        onPress={onChooseVoice}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 8 },
  title: { flex: 1, fontFamily: FONT.medium, fontSize: 16, letterSpacing: -0.2, textAlign: 'center' },
});
