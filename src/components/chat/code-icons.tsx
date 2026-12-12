import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { Text, View } from 'react-native';

import { FONT } from '@/theme/pip';

/** Jarvis Code's line icons: [SF Symbol, Material Symbol (Android and the web), a character if neither draws] */
const NAMES = {
  file: ['doc.text', 'description', '▤'],
  code: ['chevron.left.forwardslash.chevron.right', 'code', '‹›'],
  folder: ['folder', 'folder', '▱'],
  search: ['magnifyingglass', 'search', '⌕'],
  terminal: ['terminal', 'terminal', '›'],
  warning: ['exclamationmark.triangle', 'warning', '!'],
  computer: ['desktopcomputer', 'computer', '▭'],
  branch: ['arrow.triangle.branch', 'call_split', '⑂'],
  newFile: ['doc.badge.plus', 'note_add', '+'],
  newFolder: ['folder.badge.plus', 'create_new_folder', '+'],
  refresh: ['arrow.clockwise', 'refresh', '↻'],
  close: ['xmark', 'close', '×'],
  chevronRight: ['chevron.right', 'chevron_right', '›'],
  chevronDown: ['chevron.down', 'expand_more', '⌄'],
  edit: ['pencil', 'edit', '✎'],
  back: ['chevron.left', 'chevron_left', '‹'],
} as const;

export type CodeIconName = keyof typeof NAMES;

/** A decorative icon: screen readers skip it, so whatever it's on needs its own label */
export function CodeIcon({ name, color, size = 16 }: { name: CodeIconName; color: string; size?: number }) {
  const [ios, material, fallback] = NAMES[name];
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <SymbolView
        name={{ ios: ios as SFSymbol, android: material as AndroidSymbol, web: material as AndroidSymbol }}
        tintColor={color}
        size={size}
        fallback={<Text style={{ color, fontFamily: FONT.regular, fontSize: size * 0.9, lineHeight: size + 2 }}>{fallback}</Text>}
      />
    </View>
  );
}
