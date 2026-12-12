import Svg, { Path } from 'react-native-svg';

// a round speech bubble with a short tail at its lower left, on a 24-point grid (circle centred at 12,12, radius 8.5)
const BUBBLE = 'M12 3.5a8.5 8.5 0 1 1-4.1 15.95L3.5 20.5l1.05-4.4A8.5 8.5 0 0 1 12 3.5Z';

/**
 * Jarvis Chat's icon: a round outline speech bubble, drawn by the app so it looks the same on the web, Android and the
 * desktop app. Same stroke as the Lucide icons (1.75, round caps and joins).
 */
export function ChatBubbleIcon({ color, size = 18, strokeWidth = 1.75 }: { color: string; size?: number; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false} pointerEvents="none">
      <Path d={BUBBLE} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
