import { X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { ReplyIcon } from '@/components/chat/reply-icons';
import { SourceIcon } from '@/components/chat/source-icon';
import { IconButton } from '@/components/ui/icon-button';
import type { CitedSource } from '@/lib/jarvis-chat';
import { openWebPage } from '@/lib/open-web-page';
import { FONT, usePipColors } from '@/theme/pip';

type State = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

/**
 * The web pages an answer cites, numbered as in its text: a sheet from the bottom on phones, a panel on the right on
 * wide screens. Each row opens its page in the browser. On the web, Tab moves through the rows and Escape closes it.
 */
export function SourcesSheet({
  sources,
  visible,
  wide,
  onClose,
}: {
  sources: CitedSource[];
  visible: boolean;
  /** a computer-sized window: a side panel instead of a sheet */
  wide: boolean;
  onClose: () => void;
}) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const count = sources.length;

  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={wide ? styles.panelBackdrop : styles.sheetBackdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close the sources"
          // the scrim is for the mouse and touch; the keyboard closes with Escape or the Done button
          focusable={false}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            wide ? styles.panel : styles.sheet,
            { backgroundColor: c.card, borderColor: c.rim },
            wide ? { marginTop: Math.max(insets.top, 12), marginBottom: Math.max(insets.bottom, 12) } : { paddingBottom: Math.max(insets.bottom, 16) + 4 },
            glassSurface(glass, c.card, dark, 'strong'),
          ]}>
          <GlassBackdrop mode={glass} dark={dark} />
          {!wide ? <View style={[styles.grabber, { backgroundColor: c.fieldRim }]} /> : null}
          <View style={styles.header}>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]}>
                Sources
              </Text>
              <Text style={[styles.count, { color: c.muted }]}>{`${count} web page${count === 1 ? '' : 's'} cited in this answer`}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Done, close the sources"
              onPress={onClose}
              style={({ pressed }) => [styles.done, { backgroundColor: c.button }, pressed && styles.pressed]}>
              <Text style={[styles.doneLabel, { color: c.buttonText }]}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            {sources.map((source) => (
              <SourceRow key={source.id} source={source} />
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/**
 * The same list in the wide window's right panel (instead of the sheet): the selected answer's sources, with a close
 * button. The panel around it gives the width, the edge and the background.
 */
export function SourcesPanel({ sources, onClose }: { sources: CitedSource[]; onClose: () => void }) {
  const c = usePipColors();
  const count = sources.length;
  return (
    <View accessibilityLabel="Sources" style={styles.panelBody}>
      <View style={styles.panelTop}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={[styles.panelTitle, { color: c.ink }]}>
            Sources
          </Text>
          <Text style={[styles.count, { color: c.muted }]}>{`${count} web page${count === 1 ? '' : 's'} cited in this answer`}</Text>
        </View>
        <IconButton accessibilityLabel="Close the sources" icon={X} onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {sources.map((source) => (
          <SourceRow key={source.id} source={source} />
        ))}
      </ScrollView>
    </View>
  );
}

function SourceRow({ source }: { source: CitedSource }) {
  const c = usePipColors();
  const where = source.publisher && source.publisher !== source.domain ? `${source.publisher} · ${source.domain}` : source.domain;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open source ${source.id}, ${source.publisher}: ${source.title}`}
      accessibilityHint="Opens the page in your browser"
      onPress={() => openWebPage(source.url)}
      style={(state) => {
        const { hovered, focused, pressed } = state as State;
        return [styles.row, (hovered || focused) && { backgroundColor: c.field }, pressed && styles.pressed];
      }}>
      <Text style={[styles.number, { color: c.faint }]}>{source.id}</Text>
      <SourceIcon domain={source.domain} faviconUrl={source.faviconUrl} size={26} />
      <View style={styles.rowText}>
        <Text numberOfLines={2} style={[styles.rowTitle, { color: c.ink }]}>
          {source.title}
        </Text>
        <Text numberOfLines={1} style={[styles.rowWhere, { color: c.muted }]}>
          {where}
        </Text>
      </View>
      <ReplyIcon name="external" color={c.muted} size={17} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  panelBackdrop: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '75%',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingTop: 10,
  },
  panel: {
    width: 400,
    maxWidth: '92%',
    marginRight: 12,
    borderRadius: 24,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingTop: 8,
    paddingBottom: 8,
  },
  panelBody: { flex: 1 },
  panelTop: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 8, paddingTop: 8 },
  panelTitle: { fontFamily: FONT.medium, fontSize: 15, letterSpacing: -0.2 },
  grabber: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 22, paddingRight: 16, paddingVertical: 10 },
  heading: { flex: 1, gap: 2 },
  title: { fontFamily: FONT.medium, fontSize: 20, letterSpacing: -0.4 },
  count: { fontFamily: FONT.regular, fontSize: 13 },
  done: { height: 38, borderRadius: 19, paddingHorizontal: 18, justifyContent: 'center' },
  doneLabel: { fontFamily: FONT.medium, fontSize: 14 },
  list: { paddingHorizontal: 10, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, borderRadius: 16, borderCurve: 'continuous', paddingHorizontal: 12, paddingVertical: 9 },
  number: { fontFamily: FONT.medium, fontSize: 12, minWidth: 16, textAlign: 'right', fontVariant: ['tabular-nums'] },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 19 },
  rowWhere: { fontFamily: FONT.regular, fontSize: 12.5 },
  pressed: { opacity: 0.7 },
});
