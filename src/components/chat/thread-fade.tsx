import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { usePipColors } from '@/theme/pip';

/** The soft fade above the message box: the chat dissolves into the page instead of being cut off by a line */
export function ThreadFade({ height = 24 }: { height?: number }) {
  const c = usePipColors();
  return (
    <View pointerEvents="none" aria-hidden style={[styles.fade, { height }]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="thread-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.page} stopOpacity={0} />
            <Stop offset="1" stopColor={c.page} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#thread-fade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: '100%' },
});
