import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';
import { LoadingDots } from '@/components/loading/loading-dots';

/**
 * Shown after "Create account" and before anything is created: what JarvisAI collects and where it goes, and two
 * agreements to switch on. Agree creates the account; Disagree creates nothing. Bump AGREEMENT_VERSION when the text
 * changes in a way people should agree to again (it is saved on the account with the time they agreed).
 */
// 2: the agreement became the Terms of Use and Privacy Policy (src/lib/legal.ts), with the 13+ age requirement
export const AGREEMENT_VERSION = 2;

const DATA_POINTS: [string, string][] = [
  ['Your account', 'Your email and password (stored securely on JarvisAI’s server), plus any profile details you add.'],
  ['Your chats', 'Chats, projects and saved replies are kept in your account and on your device. Temporary chats aren’t saved, and you can delete any chat.'],
  ['AI replies', 'What you send, including attached images and files, goes to the AI services OpenRouter and Groq to write replies. Free models may keep prompts to improve their service.'],
  ['Voice', 'When you speak, the recording goes to Groq to be turned into text. Jarvis doesn’t keep it.'],
  ['Usage', 'How much you use Jarvis is counted to apply the limit that resets every 5 hours.'],
];

export function AgreementSheet({
  visible,
  busy,
  onAgree,
  onDisagree,
  onOpenDocument,
  onDismissed,
}: {
  visible: boolean;
  /** the account is being created */
  busy: boolean;
  onAgree: () => void;
  onDisagree: () => void;
  /** open the full document (the sheet closes; your switches stay as you left them) */
  onOpenDocument: (document: 'terms' | 'privacy') => void;
  /** iOS: once the sheet has fully gone (see hooks/use-after-close) */
  onDismissed?: () => void;
}) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const [dataOk, setDataOk] = useState(false);
  const [useOk, setUseOk] = useState(false);
  const canAgree = dataOk && useOk && !busy;

  const toggle = (value: boolean, onChange: (next: boolean) => void, title: string, detail: string) => (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      onPress={() => onChange(!value)}
      style={[styles.toggle, { backgroundColor: c.field, borderColor: value ? c.ink : c.fieldRim }]}>
      <View style={styles.toggleCopy}>
        <Text style={[styles.toggleTitle, { color: c.ink }]}>{title}</Text>
        <Text style={[styles.toggleDetail, { color: c.muted }]}>{detail}</Text>
      </View>
      {/* the whole row is the switch for screen readers, so the inner one is hidden from them */}
      <View aria-hidden>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ false: c.fieldRim, true: c.ink }}
          thumbColor={value ? c.buttonText : c.card}
          ios_backgroundColor={c.fieldRim}
        />
      </View>
    </Pressable>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType={wide ? 'fade' : 'slide'}
      onRequestClose={busy ? undefined : onDisagree}
      onDismiss={onDismissed}>
      <View style={[styles.backdrop, wide && styles.backdropWide, { backgroundColor: c.scrim }]}>
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            wide ? styles.sheetWide : { paddingBottom: Math.max(insets.bottom, 16) + 6 },
            { backgroundColor: c.card, borderColor: c.rim },
            glassSurface(glass, c.card, dark, 'strong'),
          ]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]}>Before you start</Text>
            <Text style={[styles.lead, { color: c.muted }]}>Here’s what JarvisAI collects and where it goes.</Text>

            <View style={styles.points}>
              {DATA_POINTS.map(([heading, text]) => (
                <View key={heading} style={styles.point}>
                  <Text style={[styles.pointHeading, { color: c.ink }]}>{heading}</Text>
                  <Text style={[styles.pointText, { color: c.muted }]}>{text}</Text>
                </View>
              ))}
            </View>

            <View style={styles.links}>
              <Pressable accessibilityRole="link" hitSlop={8} onPress={() => onOpenDocument('privacy')}>
                <Text style={[styles.link, { color: c.ink }]}>Read the Privacy Policy</Text>
              </Pressable>
              <Pressable accessibilityRole="link" hitSlop={8} onPress={() => onOpenDocument('terms')}>
                <Text style={[styles.link, { color: c.ink }]}>Read the Terms of Use</Text>
              </Pressable>
            </View>

            {toggle(dataOk, setDataOk, 'I agree to the Privacy Policy', 'How JarvisAI collects and uses my data, summarised above.')}
            {toggle(
              useOk,
              setUseOk,
              'I agree to the Terms of Use',
              'I’m 13 or older, I’ll use JarvisAI responsibly, and I know AI can make mistakes.',
            )}
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onDisagree}
              style={({ pressed }) => [styles.button, { backgroundColor: c.field, borderColor: c.fieldRim }, pressed && styles.pressed]}>
              <Text style={[styles.buttonLabel, { color: c.ink }]}>Disagree</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canAgree, busy }}
              accessibilityHint={canAgree ? undefined : 'Switch on both agreements first'}
              disabled={!canAgree}
              onPress={onAgree}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: c.button, borderColor: c.button },
                !canAgree && !busy && styles.waiting,
                pressed && styles.pressed,
              ]}>
              {busy ? <LoadingDots color={c.buttonText} /> : <Text style={[styles.buttonLabel, { color: c.buttonText }]}>Agree and continue</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdropWide: { justifyContent: 'center', padding: 24 },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '90%', borderWidth: 1, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous', paddingTop: 22 },
  sheetWide: { borderRadius: 24, paddingBottom: 18 },
  body: { paddingHorizontal: 22, paddingBottom: 12, gap: 14 },
  title: { fontFamily: FONT.semibold, fontSize: 22, letterSpacing: -0.4 },
  lead: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 21, marginTop: -6 },
  points: { gap: 12 },
  point: { gap: 2 },
  pointHeading: { fontFamily: FONT.medium, fontSize: 14 },
  pointText: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  link: { fontFamily: FONT.medium, fontSize: 14, textDecorationLine: 'underline' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 18, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 12 },
  toggleCopy: { flex: 1, minWidth: 0, gap: 2 },
  toggleTitle: { fontFamily: FONT.medium, fontSize: 15 },
  toggleDetail: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 22, paddingTop: 10 },
  button: { flex: 1, minHeight: 50, borderRadius: 25, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  buttonLabel: { fontFamily: FONT.medium, fontSize: 15 },
  waiting: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
});
