import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * The icons under a reply, drawn here so they look the same on iPhone, Android and the web: thin rounded outlines on
 * a 24-unit grid, 1.75 wide. (The system symbol sets differ by platform, and Material's look heavy beside SF Symbols.)
 */

export type ReplyIconName = 'copy' | 'check' | 'bookmark' | 'bookmarkFilled' | 'share' | 'branch' | 'globe' | 'external';

export function ReplyIcon({ name, color, size = 18 }: { name: ReplyIconName; color: string; size?: number }) {
  const stroke = { stroke: color, strokeWidth: 1.75, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    // decorative: the button around it carries the label for screen readers
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'copy' ? (
        <>
          <Rect x={8.5} y={8.5} width={12} height={12} rx={2.5} {...stroke} />
          <Path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5" {...stroke} />
        </>
      ) : name === 'check' ? (
        <Path d="M5 12.5l4.5 4.5L19 7.5" {...stroke} />
      ) : name === 'bookmark' || name === 'bookmarkFilled' ? (
        <Path
          d="M7 3.5h10A1.5 1.5 0 0 1 18.5 5v15.5L12 16.5l-6.5 4V5A1.5 1.5 0 0 1 7 3.5z"
          {...stroke}
          fill={name === 'bookmarkFilled' ? color : 'none'}
        />
      ) : name === 'share' ? (
        <>
          <Path d="M12 14.5V3.5" {...stroke} />
          <Path d="M8 7.5l4-4 4 4" {...stroke} />
          <Path d="M8.5 10.5H7A2.5 2.5 0 0 0 4.5 13v5A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-5a2.5 2.5 0 0 0-2.5-2.5h-1.5" {...stroke} />
        </>
      ) : name === 'external' ? (
        // a page that opens in the browser
        <>
          <Path d="M13.5 4.5h6v6" {...stroke} />
          <Path d="M19.5 4.5l-9 9" {...stroke} />
          <Path d="M17.5 14v3.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2H10" {...stroke} />
        </>
      ) : name === 'branch' ? (
        <>
          <Circle cx={6.5} cy={5.5} r={2} {...stroke} />
          <Circle cx={6.5} cy={18.5} r={2} {...stroke} />
          <Circle cx={17.5} cy={7.5} r={2} {...stroke} />
          <Path d="M6.5 7.5v9" {...stroke} />
          <Path d="M17.5 9.5c0 3.5-2.5 5.5-6 5.5h-1.5A3.5 3.5 0 0 0 6.5 18.5" {...stroke} />
        </>
      ) : (
        <>
          <Circle cx={12} cy={12} r={8.5} {...stroke} />
          <Path d="M3.5 12h17" {...stroke} />
          <Path d="M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z" {...stroke} />
        </>
      )}
    </Svg>
  );
}
