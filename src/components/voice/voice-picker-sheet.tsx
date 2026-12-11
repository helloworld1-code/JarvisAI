import * as Speech from 'expo-speech';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  OTHER_LANGUAGES,
  TONES,
  accentName,
  listVoices,
  previewVoice,
  setSpeakingVoice,
  useSpeakingVoice,
  type SpeakingVoice,
  type VoiceOption,
} from '@/lib/speaking-voice';
import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';
import { LoadingDots } from '@/components/loading/loading-dots';

const MORE_VOICES =
  Platform.OS === 'ios'
    ? 'More voices: iPhone Settings → Accessibility → Spoken Content → Voices, then pick a language. Enhanced and Premium voices sound the most natural.'
    : Platform.OS === 'android'
      ? 'More voices: phone Settings → Accessibility → Text-to-speech → Preferred engine settings → Install voice data.'
      : 'Voices come from your browser and computer.';

/** Choose Jarvis's accent, voice and tone; every choice plays a short preview */
export function VoicePickerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const choice = useSpeakingVoice();
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void listVoices().then((list) => {
      if (active) setVoices(list);
    });
    return () => {
      active = false;
      void Speech.stop();
    };
  }, [visible]);

  const accents = useMemo(() => {
    const unique = [...new Set((voices ?? []).map((voice) => voice.accent).filter((accent) => accent.startsWith('en')))];
    // the most familiar accents first, then the rest by name
    const order = ['en-US', 'en-GB', 'en-AU', 'en-IN', 'en-IE', 'en-ZA'];
    return unique.sort((a, b) => {
      const ai = order.indexOf(a);
      const bi = order.indexOf(b);
      if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      return accentName(a).localeCompare(accentName(b));
    });
  }, [voices]);
  const accentVoices = (voices ?? []).filter((voice) => voice.accent === choice.accent);
  const pickAccent = (accent: string) => {
    const first = (voices ?? []).find((voice) => voice.accent === accent);
    choose({ ...choice, accent, voiceId: first?.id ?? null });
  };

  const choose = (next: SpeakingVoice) => {
    setSpeakingVoice(next);
    previewVoice();
  };

  const chip = (key: string, label: string, selected: boolean, onPress: () => void, detail?: string) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? c.ink : c.field, borderColor: selected ? c.ink : c.fieldRim },
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.chipLabel, { color: selected ? c.buttonText : c.ink }]}>{label}</Text>
      {detail ? <Text style={[styles.chipDetail, { color: selected ? c.buttonText : c.muted }]}>{detail}</Text> : null}
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close voice choices" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.rim, paddingBottom: Math.max(insets.bottom, 16) + 8 }, glassSurface(glass, c.card, dark, 'strong')]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <View style={[styles.grabber, { backgroundColor: c.fieldRim }]} />
          <View style={styles.headerRow}>
            <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]}>Jarvis&apos;s voice</Text>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.doneButton, { backgroundColor: c.button }, pressed && styles.pressed]}>
              <Text style={[styles.doneLabel, { color: c.buttonText }]}>Done</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={[styles.caption, { color: c.muted }]}>English accent</Text>
            {voices === null ? (
              <LoadingDots color={c.ink} style={styles.loading} />
            ) : (
              <View style={styles.wrap}>
                {chip('default', 'Phone default', choice.accent === null, () => choose({ ...choice, accent: null, voiceId: null }))}
                {accents.map((accent) => chip(accent, accentName(accent), choice.accent === accent, () => pickAccent(accent)))}
              </View>
            )}

            <Text style={[styles.caption, { color: c.muted }]}>Other languages</Text>
            <Text style={[styles.note, { color: c.muted }]}>In voice mode, Jarvis answers in the language you pick.</Text>
            <View style={styles.wrap}>
              {OTHER_LANGUAGES.map((language) =>
                chip(language.code, language.name, choice.accent === language.code, () => pickAccent(language.code)),
              )}
            </View>
            {choice.accent && !choice.accent.startsWith('en') && voices !== null && accentVoices.length === 0 ? (
              <Text style={[styles.note, { color: c.error }]}>
                {`This phone has no ${accentName(choice.accent)} voice yet, so the preview may sound wrong. Add one with the steps at the bottom.`}
              </Text>
            ) : null}

            {choice.accent && accentVoices.length > 0 ? (
              <>
                <Text style={[styles.caption, { color: c.muted }]}>{`${accentName(choice.accent)} voices`}</Text>

                <View style={styles.wrap}>
                  {accentVoices.map((voice) =>
                    chip(voice.id, voice.label, choice.voiceId === voice.id, () => choose({ ...choice, voiceId: voice.id }), voice.detail),
                  )}
                </View>
              </>
            ) : null}

            <Text style={[styles.caption, { color: c.muted }]}>Tone</Text>
            <View style={styles.wrap}>
              {TONES.map((tone) =>
                chip(tone.id, tone.label, choice.tone === tone.id, () => choose({ ...choice, tone: tone.id }), tone.detail),
              )}
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={previewVoice}
              style={({ pressed }) => [styles.preview, { borderColor: c.rim, backgroundColor: c.field }, pressed && styles.pressed]}>
              <Text style={[styles.previewLabel, { color: c.ink }]}>▶  Play a preview</Text>
            </Pressable>
            <Text style={[styles.note, { color: c.faint }]}>{MORE_VOICES}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    maxHeight: '86%',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingTop: 10,
  },
  grabber: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingVertical: 8 },
  title: { fontFamily: FONT.medium, fontSize: 20, letterSpacing: -0.4 },
  doneButton: { height: 38, borderRadius: 19, paddingHorizontal: 18, justifyContent: 'center' },
  doneLabel: { fontFamily: FONT.medium, fontSize: 14 },
  body: { paddingHorizontal: 22, paddingBottom: 8, gap: 10 },
  caption: { fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase', marginTop: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, borderRadius: 20, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 8, justifyContent: 'center' },
  chipLabel: { fontFamily: FONT.medium, fontSize: 14 },
  chipDetail: { fontFamily: FONT.regular, fontSize: 11, marginTop: 1 },
  loading: { alignSelf: 'flex-start', marginVertical: 8 },
  preview: { height: 50, borderRadius: 25, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  previewLabel: { fontFamily: FONT.medium, fontSize: 15 },
  note: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, marginTop: 4 },
  pressed: { opacity: 0.7 },
});
