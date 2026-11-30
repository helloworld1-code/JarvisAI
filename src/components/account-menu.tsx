import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView, type AndroidSymbol, type SFSymbol } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions, type PressableStateCallbackType } from 'react-native';
import Svg, { Circle, Line, Rect } from 'react-native-svg';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { appAlert } from '@/components/app-dialog';
import { fetchProfile } from '@/lib/profile';
import { authClient } from '@/lib/auth-client';
import { fetchUsage, formatTimeLeft, type Usage } from '@/lib/usage';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * The account button at the foot of the sidebar (and the phone menu): your photo and name. It opens a menu above
 * it with your email, Settings, Jarvis Code, how much of your 5-hour usage is left, and Log out.
 */

const SYMBOLS: Record<'settings' | 'logout' | 'usage', { ios: SFSymbol; android: AndroidSymbol; web: AndroidSymbol }> = {
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  usage: { ios: 'gauge.with.dots.needle.33percent', android: 'speed', web: 'speed' },
};

const hovered = (state: PressableStateCallbackType) => (state as PressableStateCallbackType & { hovered?: boolean }).hovered === true;

/** Jarvis's head, small: the mark for Jarvis Code */
function JarvisMark({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1={12} y1={3.5} x2={12} y2={6.5} stroke={color} strokeWidth={1.75} strokeLinecap="round" />
      <Circle cx={12} cy={3} r={1.25} fill={color} />
      <Rect x={4} y={6.5} width={16} height={13} rx={5} stroke={color} strokeWidth={1.75} fill="none" />
      <Circle cx={9.25} cy={13} r={1.6} fill={color} />
      <Circle cx={14.75} cy={13} r={1.6} fill={color} />
    </Svg>
  );
}

export function AccountMenu({ onNavigate }: { /** called before leaving the screen, e.g. to close the phone menu */ onNavigate?: () => void }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const { height } = useWindowDimensions();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; bottom: number; width: number } | null>(null);
  const [profile, setProfile] = useState<{ name: string; email: string; avatar: string | null }>({ name: '', email: '', avatar: null });
  // null while loading; 'unavailable' when the usage can't be read (e.g. offline)
  const [usage, setUsage] = useState<Usage | 'unavailable' | null>(null);

  // your name and photo, refreshed whenever this screen comes back into view (e.g. after editing your profile)
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const { data } = await authClient.getSession();
        const email = data?.user.email ?? '';
        try {
          const loaded = await fetchProfile();
          const avatar = loaded.avatarUrl;
          if (active) setProfile({ name: loaded.fullName.trim(), email, avatar });
        } catch {
          if (active) setProfile((current) => ({ ...current, email }));
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  const displayName = profile.name || profile.email.split('@')[0] || 'Your account';
  const initial = (displayName.trim()[0] ?? 'J').toUpperCase();

  const openMenu = () => {
    anchorRef.current?.measureInWindow((x, y, width) => {
      setPosition({ left: x, bottom: height - y + 8, width: Math.max(width, 248) });
      setOpen(true);
    });
    setUsage(null);
    void fetchUsage().then((result) => setUsage(result ?? 'unavailable'));
  };
  const close = () => setOpen(false);

  // live while the menu is open: usage and the reset countdown refresh every 10 seconds
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      void fetchUsage().then((result) => {
        if (result) setUsage(result);
      });
    }, 10_000);
    return () => clearInterval(timer);
  }, [open]);

  const goToSettings = () => {
    close();
    onNavigate?.();
    router.push('/settings');
  };

  const confirmLogOut = () => {
    close();
    appAlert('Log out?', 'Your chats stay saved to your account. You can sign in again at any time.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: () =>
          void authClient.signOut().then(({ error }) => {
            if (error) appAlert('Could not log out', error.message ?? 'Please try again.');
            else router.replace('/login');
          }),
      },
    ]);
  };

  const left = usage && usage !== 'unavailable' ? Math.max(0, 1 - usage.used / usage.cap) : null;
  const usageDetail =
    usage === null
      ? 'Checking…'
      : usage === 'unavailable'
        ? 'Usage isn’t available right now'
        : usage.resetsAt
          ? `${Math.round((left ?? 0) * 100)}% left · resets in ${formatTimeLeft(usage.resetsAt)}`
          : `${Math.round((left ?? 1) * 100)}% left · Resets every 5 hours`;

  const row = (label: string, leading: ReactNode, onPress?: () => void, detail?: ReactNode) => (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      disabled={!onPress}
      onPress={onPress}
      style={(state) => [styles.row, onPress && hovered(state) && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
      <View style={styles.rowIcon}>{leading}</View>
      <View style={styles.rowCopy}>
        <Text style={[styles.rowLabel, { color: c.ink }]}>{label}</Text>
        {detail}
      </View>
    </Pressable>
  );

  return (
    <>
      <View ref={anchorRef} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${displayName}. Account menu`}
          accessibilityState={{ expanded: open }}
          onPress={openMenu}
          style={(state) => [styles.account, (hovered(state) || open) && { backgroundColor: c.field }, state.pressed && styles.pressed]}>
          <View style={[styles.avatar, { backgroundColor: c.ink }]}>
            {/* your initial underneath, the photo on top: if the photo can't load, the initial still shows */}
            <Text style={[styles.initial, { color: c.buttonText }]}>{initial}</Text>
            {profile.avatar ? <Image source={{ uri: profile.avatar }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
          </View>
          <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
            {displayName}
          </Text>
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close account menu" onPress={close} style={StyleSheet.absoluteFill} />
        {position ? (
          <View
            accessibilityViewIsModal
            style={[
              styles.menu,
              { left: position.left, bottom: position.bottom, width: position.width, backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow },
              glassSurface(glass, c.card, dark, 'strong'),
            ]}>
            <GlassBackdrop mode={glass} dark={dark} />
            <Text numberOfLines={1} style={[styles.email, { color: c.muted }]}>
              {profile.email || 'Your Jarvis account'}
            </Text>
            {row('Settings', <SymbolView name={SYMBOLS.settings} tintColor={c.ink} size={18} />, goToSettings)}
            {row('Jarvis Code', <JarvisMark color={c.ink} />, () => {
              close();
              appAlert('Jarvis Code is coming soon', 'Jarvis’s coding workspace isn’t ready yet.');
            })}
            {row(
              'Usage',
              <SymbolView name={SYMBOLS.usage} tintColor={c.ink} size={18} />,
              undefined,
              <View style={styles.usage}>
                <View style={[styles.track, { backgroundColor: c.field }]}>
                  <View style={[styles.fill, { backgroundColor: c.ink, width: `${Math.round((left ?? 1) * 100)}%` }]} />
                </View>
                <Text style={[styles.usageText, { color: c.muted }]}>{usageDetail}</Text>
              </View>,
            )}
            <View style={[styles.divider, { backgroundColor: c.rim }]} />
            {row('Log out', <SymbolView name={SYMBOLS.logout} tintColor={c.ink} size={18} />, confirmLogOut)}
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  account: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, borderRadius: 26 },
  avatar: { width: 34, height: 34, borderRadius: 17, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: FONT.medium, fontSize: 15 },
  name: { flex: 1, minWidth: 0, fontFamily: FONT.medium, fontSize: 15 },
  pressed: { opacity: 0.7 },
  menu: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 6,
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  email: { fontFamily: FONT.regular, fontSize: 13, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12 },
  rowIcon: { width: 22, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, minWidth: 0, gap: 6 },
  rowLabel: { fontFamily: FONT.medium, fontSize: 15 },
  usage: { gap: 5 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  usageText: { fontFamily: FONT.regular, fontSize: 12 },
  divider: { height: 1, marginVertical: 4, marginHorizontal: 6 },
});
