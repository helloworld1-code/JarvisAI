import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Head from '@/components/page-head';
import { GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { DotGrid } from '@/components/dot-grid';
import { LEGAL_UPDATED, type LegalDocument } from '@/lib/legal';
import { FONT, usePipColors } from '@/theme/pip';

/** A legal document (Terms of Use, Privacy Policy) as a readable page; open to everyone, signed in or not */
export function LegalDocumentScreen({ document }: { document: LegalDocument }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={[styles.screen, { backgroundColor: c.page, experimental_backgroundImage: c.glow }]}>
      <DotGrid />
      <Head>
        <title>{`${document.title} · JarvisAI`}</title>
      </Head>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          onPress={goBack}
          style={({ pressed }) => [styles.backButton, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark), pressed && (glass === 'none' ? styles.pressed : glassPressed)]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text style={[styles.backIcon, { color: c.ink }]}>‹</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 20) + 32 }]}>
        <View style={[styles.page, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]}>{document.title}</Text>
          <Text style={[styles.updated, { color: c.muted }]}>{`Last updated ${LEGAL_UPDATED}`}</Text>
          <Text selectable style={[styles.paragraph, { color: c.ink }]}>{document.intro}</Text>
          {document.sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text accessibilityRole="header" style={[styles.heading, { color: c.ink }]}>{section.heading}</Text>
              {section.paragraphs.map((paragraph) => (
                <Text key={paragraph} selectable style={[styles.paragraph, { color: c.ink }]}>{paragraph}</Text>
              ))}
              {section.points?.map((point) => (
                <View key={point} style={styles.point}>
                  <Text style={[styles.bullet, { color: c.muted }]}>•</Text>
                  <Text selectable style={[styles.paragraph, styles.pointText, { color: c.ink }]}>{point}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  backButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontFamily: FONT.regular, fontSize: 30, lineHeight: 32, marginTop: -3 },
  pressed: { opacity: 0.7 },
  scroll: { flexGrow: 1, paddingHorizontal: 16, alignItems: 'center' },
  page: { width: '100%', maxWidth: 720, borderWidth: 1, borderRadius: 26, borderCurve: 'continuous', paddingHorizontal: 24, paddingVertical: 28, gap: 12 },
  title: { fontFamily: FONT.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  updated: { fontFamily: FONT.regular, fontSize: 13, marginTop: -4, marginBottom: 6 },
  section: { gap: 8, marginTop: 10 },
  heading: { fontFamily: FONT.semibold, fontSize: 17, lineHeight: 23 },
  paragraph: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 23 },
  point: { flexDirection: 'row', gap: 8, paddingRight: 4 },
  bullet: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 23 },
  pointText: { flex: 1 },
});
