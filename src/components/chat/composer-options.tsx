import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type PressableStateCallbackType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { useAfterClose } from '@/hooks/use-after-close';
import type { OpenFolder } from '@/lib/code/folder';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * The row under the message box: which project a new chat goes in, and in Jarvis Code the project folder. (The model
 * and Jarvis Code's mode are chosen in the message box's toolbar and its "+" menu: src/components/composer.)
 */

type Project = { id: string; name: string };
type Sheet = 'project' | 'folder' | null;

/** Jarvis Code's folder, where a project folder can be opened (Chrome and Edge on a computer) */
export type CodeOptions = {
  folder: OpenFolder | null;
  busy: boolean;
  onPickFolder: () => void;
  onCloseFolder: () => void;
};

const ICONS: Record<string, { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol }> = {
  folder: { ios: 'folder', android: 'folder', web: 'folder' },
  chevron: { ios: 'chevron.down', android: 'expand_more', web: 'expand_more' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
};

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

export function ComposerOptions({
  projects,
  projectId,
  showProject,
  onPickProject,
  onNewProject,
  code,
  inline = false,
}: {
  code?: CodeOptions;
  /** wide windows: the pills sit in the message box's toolbar (32 tall, no row of their own) */
  inline?: boolean;
  projects: Project[];
  projectId: string | null;
  /** projects are chosen for a new chat; a chat keeps the project it started in */
  showProject: boolean;
  onPickProject: (projectId: string | null) => void;
  onNewProject: () => void;
}) {
  const c = usePipColors();
  const [sheet, setSheet] = useState<Sheet>(null);
  const project = projects.find((item) => item.id === projectId);

  const icon = (name: keyof typeof ICONS, color: string, size = 15) => (
    <SymbolView
      name={ICONS[name]}
      tintColor={color}
      size={size}
      fallback={<Text style={{ color, fontFamily: FONT.regular, fontSize: size }}>•</Text>}
    />
  );

  const pill = (key: Sheet, label: string, a11y: string, leading?: ReactNode, dim = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ expanded: sheet === key }}
      onPress={() => setSheet(key)}
      style={(state) => [styles.pill, inline && styles.inlinePill, (hovered(state) || sheet === key) && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
      {leading}
      <Text numberOfLines={1} style={[styles.pillLabel, { color: dim ? c.muted : c.ink }]}>
        {label}
      </Text>
      {icon('chevron', c.muted, 12)}
    </Pressable>
  );

  const row = (key: string, title: string, detail: string | null, selected: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      onPress={onPress}
      style={(state) => [styles.option, (hovered(state) || selected) && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
      <View style={styles.optionCopy}>
        <View style={styles.optionTitleRow}>
          <Text style={[styles.optionTitle, { color: c.ink }]}>{title}</Text>
        </View>
        {detail ? <Text style={[styles.optionDetail, { color: c.muted }]}>{detail}</Text> : null}
      </View>
      {selected ? icon('check', c.ink, 16) : null}
    </Pressable>
  );

  const close = () => setSheet(null);
  const { run, onDismissed } = useAfterClose(close);

  return (
    <>
      {showProject || code ? (
        <View style={inline ? styles.inline : styles.bar}>
          <View style={styles.side}>
            {showProject
              ? pill('project', project?.name ?? 'No project', `Project: ${project?.name ?? 'none'}. Change project`, icon('folder', c.muted, 14))
              : null}
            {code
              ? pill(
                  'folder',
                  code.folder ? code.folder.name : 'Open folder',
                  code.folder ? `Project folder: ${code.folder.name}. Change or close it` : 'Open a project folder for Jarvis to work in',
                  icon('folder', c.muted, 14),
                  !code.folder,
                )
              : null}
          </View>
        </View>
      ) : null}

      <OptionSheet
        visible={sheet !== null}
        title={sheet === 'project' ? 'Project' : 'Project folder'}
        onClose={close}
        onDismissed={onDismissed}>
        {sheet === 'folder' && code ? (
          <>
            <Text style={[styles.note, { color: c.muted }]}>
              {code.folder
                ? `Jarvis reads and edits files only inside ${code.folder.name}, and never opens secret files such as .env. Reloading the page closes the folder.`
                : 'Pick a folder and Jarvis reads and edits the files in it for you. Your browser asks you to allow editing first.'}
            </Text>
            {row('pick', code.folder ? 'Change folder' : 'Open a project folder', null, false, () => {
              close();
              code.onPickFolder();
            })}
            {code.folder && !code.busy
              ? row('close', 'Close folder', 'Jarvis Code goes back to being a chat', false, () => {
                  close();
                  code.onCloseFolder();
                })
              : null}
          </>
        ) : sheet === 'project' ? (
          <>
            {row('none', 'No project', 'A regular chat', projectId === null, () => {
              onPickProject(null);
              close();
            })}
            {projects.map((item) =>
              row(item.id, item.name, null, item.id === projectId, () => {
                onPickProject(item.id);
                close();
              }),
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => run(onNewProject)}
              style={(state) => [styles.option, hovered(state) && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
              <View style={styles.optionTitleRow}>
                {icon('plus', c.ink, 15)}
                <Text style={[styles.optionTitle, { color: c.ink }]}>New project</Text>
              </View>
            </Pressable>
          </>
        ) : null}
      </OptionSheet>
    </>
  );
}

/** A list that rises from the bottom on phones and sits as a centred card on wide screens */
function OptionSheet({
  visible,
  title,
  onClose,
  onDismissed,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** iOS: once the list has fully gone (see hooks/use-after-close) */
  onDismissed: () => void;
  children: ReactNode;
}) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose} onDismiss={onDismissed}>
      <View style={[styles.backdrop, wide && styles.backdropWide]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Close ${title.toLowerCase()} list`}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            wide ? styles.sheetWide : { paddingBottom: Math.max(insets.bottom, 12) + 6 },
            { backgroundColor: c.card, borderColor: c.rim },
            glassSurface(glass, c.card, dark, 'strong'),
          ]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text accessibilityRole="header" style={[styles.sheetTitle, { color: c.ink }]}>
            {title}
          </Text>
          <ScrollView contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // sits just under the message box, inset so the pills line up with the box's rounded ends
  bar: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 8, marginTop: 4 },
  side: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 0 },
  inline: { flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  pill: { minHeight: 36, maxWidth: 220, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 18 },
  inlinePill: { minHeight: 32, maxWidth: 200, borderRadius: 16 },
  pillLabel: { flexShrink: 1, fontFamily: FONT.medium, fontSize: 13 },
  pressed: { opacity: 0.7 },
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdropWide: { justifyContent: 'center', padding: 24 },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '82%',
    borderWidth: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderCurve: 'continuous',
    paddingTop: 18,
  },
  sheetWide: { borderRadius: 24, paddingBottom: 10 },
  sheetTitle: { fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3, paddingHorizontal: 20, paddingBottom: 8 },
  sheetBody: { paddingHorizontal: 10, paddingBottom: 8, gap: 2 },
  option: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 16 },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
  optionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionTitle: { fontFamily: FONT.medium, fontSize: 15 },
  optionDetail: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  note: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, paddingHorizontal: 12, paddingVertical: 8 },
});
