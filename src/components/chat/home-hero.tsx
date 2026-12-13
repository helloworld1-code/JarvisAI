import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { PipMark, PipPeekCard } from '@/components/auth/auth-ui';
import type { PipController } from '@/components/pip/use-pip';
import { FONT, usePipColors } from '@/theme/pip';

const isHovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

type Props = {
  pip: PipController;
  /** under 768 points: a small Pip over a centred greeting (the side's name is in the top bar) */
  phone: boolean;
  /** 1024 points and wider: Pip (60) over a centred greeting (30), with the message box right under them */
  desktop?: boolean;
  /** the card's width on larger screens */
  width: number;
  incognito: boolean;
  online: boolean;
  workspace: 'chat' | 'code';
  /** "Good morning Dwen, what can I do for you?" */
  greeting: string;
  onReload: () => void;
  /** the offline symbol in the Try again button */
  reloadIcon: ReactNode;
  /** Jarvis Code: the note about opening a project folder */
  codeNote: ReactNode;
};

/**
 * The empty chat's welcome: on a computer Pip peeking over a card with the greeting; on a phone Pip on his own
 * (60 points) over the greeting (27 points), centred, with the message box pinned at the bottom of the screen.
 * Wide windows (1024 and up) use the phone's arrangement, a little larger, with the message box under it.
 * A temporary chat, being offline and Jarvis Code each say their own line under it.
 */
export function HomeHero({ pip, phone, desktop = false, width, incognito, online, workspace, greeting, onReload, reloadIcon, codeNote }: Props) {
  const c = usePipColors();
  const centred = (phone || desktop) && styles.centred;
  const codeTitle = desktop ? 'What should we build?' : 'What are we building?';
  const copy = (
    <>
      <Text accessibilityRole="header" style={[styles.title, phone && styles.phoneTitle, desktop && styles.desktopTitle, { color: c.ink }]}>
        {incognito ? 'Jarvis isn’t looking' : !online ? 'Jarvis is offline' : workspace === 'code' ? codeTitle : greeting}
      </Text>
      {incognito ? (
        <Text style={[styles.text, centred, { color: c.muted }]}>
          This chat isn’t saved and disappears when you leave it. Messages are still sent to the AI for replies.
        </Text>
      ) : !online ? (
        <>
          <Text style={[styles.text, centred, { color: c.muted }]}>Reconnect to the internet to chat. Your saved chats are still in the menu.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reload Jarvis"
            onPress={onReload}
            style={(state) => [
              styles.reload,
              (phone || desktop) && styles.reloadCentred,
              { borderColor: c.rim },
              isHovered(state) && { backgroundColor: c.field },
              state.pressed && styles.pressed,
            ]}>
            {reloadIcon}
            <Text style={[styles.reloadText, { color: c.ink }]}>Try again</Text>
          </Pressable>
        </>
      ) : workspace === 'code' ? (
        <>
          {/* wide windows: the message box under the title says the rest (its folder pill and mode) */}
          {desktop ? null : <Text style={[styles.text, centred, { color: c.muted }]}>Paste your code or error, or describe what to build.</Text>}
          {codeNote}
        </>
      ) : null}
    </>
  );

  if (desktop) {
    return (
      <View style={styles.desktop}>
        <PipMark pip={pip} size={60} />
        <View style={styles.phoneCopy}>{copy}</View>
      </View>
    );
  }
  if (phone) {
    return (
      <View style={styles.phone}>
        <PipMark pip={pip} size={60} />
        <View style={styles.phoneCopy}>{copy}</View>
      </View>
    );
  }
  return (
    <PipPeekCard pip={pip} width={width} cardStyle={styles.card}>
      <Text style={[styles.caption, { color: c.muted }]}>
        {incognito ? 'Temporary chat' : !online ? 'Offline' : workspace === 'code' ? 'Jarvis Code' : 'Jarvis'}
      </Text>
      {copy}
    </PipPeekCard>
  );
}

const styles = StyleSheet.create({
  card: { padding: 26 },
  caption: { fontFamily: FONT.regular, fontSize: 13, letterSpacing: 0.2 },
  title: { fontFamily: FONT.medium, fontSize: 30, lineHeight: 36, letterSpacing: -0.9, marginTop: 10 },
  text: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 22, marginTop: 10 },
  phone: { width: '100%', maxWidth: 420, alignItems: 'center', gap: 16, paddingHorizontal: 8 },
  desktop: { width: '100%', alignItems: 'center', gap: 16 },
  desktopTitle: { fontSize: 30, lineHeight: 36, letterSpacing: -0.8, marginTop: 0, textAlign: 'center' },
  phoneCopy: { width: '100%', alignItems: 'center' },
  phoneTitle: { fontSize: 27, lineHeight: 33, letterSpacing: -0.7, marginTop: 0, textAlign: 'center' },
  centred: { textAlign: 'center' },
  reload: {
    alignSelf: 'flex-start',
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 14,
  },
  // phones: centred, and 44 points tall to tap
  reloadCentred: { alignSelf: 'center', minHeight: 44 },
  reloadText: { fontFamily: FONT.medium, fontSize: 14 },
  pressed: { opacity: 0.68 },
});
