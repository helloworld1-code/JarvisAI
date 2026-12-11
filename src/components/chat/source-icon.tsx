import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

/** Icons that failed to load, so every other place showing the same site goes straight to its letter */
const failedIcons = new Set<string>();

const SECOND_LEVEL = new Set(['co', 'com', 'gov', 'org', 'net', 'ac', 'edu', 'or', 'ne', 'go', 'mil']);

/** The letter for a site without an icon: "W" for en.wikipedia.org, "D" for dfa.gov.ph, "B" for bbc.co.uk */
function siteLetter(domain: string) {
  const parts = domain.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  let name = parts.length >= 2 ? parts[parts.length - 2]! : (parts[0] ?? '');
  if (parts.length >= 3 && parts[parts.length - 1]!.length === 2 && SECOND_LEVEL.has(name)) name = parts[parts.length - 3]!;
  return (name.match(/[a-z0-9]/)?.[0] ?? '?').toUpperCase();
}

/**
 * A cited site's icon in a fixed-size circle: its favicon (kept in the image cache), or the site's first letter when
 * it has none or it doesn't load. Decorative: the button or link around it names the source.
 */
export function SourceIcon({
  domain,
  faviconUrl,
  size = 18,
  ring,
}: {
  domain: string;
  faviconUrl: string | null;
  size?: number;
  /** a thin outline in the surface colour, so overlapping icons stay apart */
  ring?: string;
}) {
  const c = usePipColors();
  const [failed, setFailed] = useState(() => !faviconUrl || failedIcons.has(faviconUrl));
  const inner = Math.round(size * 0.72);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: failed ? c.field : '#FFFFFF' },
        ring ? { borderWidth: 1.5, borderColor: ring } : null,
      ]}>
      {failed || !faviconUrl ? (
        <Text style={[styles.letter, { color: c.muted, fontSize: Math.max(8, Math.round(size * 0.5)) }]}>{siteLetter(domain)}</Text>
      ) : (
        <Image
          source={{ uri: faviconUrl }}
          cachePolicy="memory-disk"
          contentFit="contain"
          style={{ width: inner, height: inner }}
          onError={() => {
            failedIcons.add(faviconUrl);
            setFailed(true);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontFamily: FONT.semibold, includeFontPadding: false },
});
