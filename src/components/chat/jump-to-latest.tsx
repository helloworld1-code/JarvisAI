import { ArrowDown } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { GlassFab } from '@/components/glass';
import { usePipColors } from '@/theme/pip';

/**
 * A round ↓ button that floats above the message box while you are scrolled up in a chat, and takes you back to the
 * latest message. It isn't shown at the bottom of the chat.
 */
export function JumpToLatest({ onPress, size = 36 }: { onPress: () => void; /** 40 on phones */ size?: number }) {
  const c = usePipColors();
  return (
    <View pointerEvents="box-none" style={styles.lane}>
      {/* a 44-point tap area around the button */}
      <GlassFab accessibilityLabel="Jump to the latest message" tooltip="Jump to latest" size={size} hitSlop={Math.max(0, (44 - size) / 2)} onPress={onPress}>
        <ArrowDown size={18} color={c.ink} strokeWidth={1.75} />
      </GlassFab>
    </View>
  );
}

const styles = StyleSheet.create({
  // centred over the message box, 10 points above it
  lane: { position: 'absolute', left: 0, right: 0, bottom: '100%', marginBottom: 10, alignItems: 'center', zIndex: 3 },
});
