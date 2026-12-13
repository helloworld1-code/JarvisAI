import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { ChevronsUpDown, FileText, LogOut, Settings, Shield, type LucideIcon } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { appAlert } from '@/components/app-dialog';
import { shortcutLabel, useCanHover } from '@/components/sidebar/sidebar-metrics';
import { UsageMeter } from '@/components/sidebar/usage-meter';
import { focusRingStyle, useFocusRing, useWebTitle } from '@/components/ui/focus-ring';
import { fetchProfile } from '@/lib/profile';
import { authClient } from '@/lib/auth-client';
import { fetchUsage, type Usage } from '@/lib/usage';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * The account row at the foot of the sidebar (and the phone menu): your photo and name. The whole row opens a menu
 * above it: your email, the usage meter, Settings, Terms of Use, Privacy Policy and Log out. In the collapsed rail
 * (`compact`) only the photo shows.
 */

const MENU_WIDTH = 260;

export function AccountMenu({
  onNavigate,
  compact = false,
}: {
  /** called before leaving the screen, e.g. to close the phone menu */
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const canHover = useCanHover();
  const { width: windowWidth, height } = useWindowDimensions();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const buttonRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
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
  useWebTitle(buttonRef, compact ? displayName : undefined);

  const openMenu = () => {
    anchorRef.current?.measureInWindow((x, y, width) => {
      // as wide as the row (at least 260), and kept inside the window
      const menuWidth = Math.min(Math.max(width, MENU_WIDTH), windowWidth - 16);
      setPosition({ left: Math.max(8, Math.min(x, windowWidth - menuWidth - 8)), bottom: height - y + 8, width: menuWidth });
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

  const goTo = (path: '/settings' | '/terms' | '/privacy') => {
    close();
    onNavigate?.();
    router.push(path);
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

  const avatar = (
    <View style={[styles.avatar, { backgroundColor: c.ink }]}>
      {/* your initial underneath, the photo on top: if the photo can't load, the initial still shows */}
      <Text style={[styles.initial, { color: c.buttonText }]}>{initial}</Text>
      {profile.avatar ? <Image source={{ uri: profile.avatar }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
    </View>
  );

  return (
    <>
      <View ref={anchorRef} collapsable={false} style={compact && styles.compactAnchor}>
        <Pressable
          ref={buttonRef}
          role="button"
          aria-label={`${displayName}. Account menu`}
          aria-expanded={open}
          aria-haspopup="menu"
          onPress={openMenu}
          onHoverIn={() => setHovered(true)}
          onHoverOut={() => setHovered(false)}
          onFocus={onFocus}
          onBlur={onBlur}
          style={({ pressed }) => [
            compact ? styles.compact : styles.account,
            hovered && { backgroundColor: c.rim },
            (open || pressed) && { backgroundColor: c.field },
            focusVisible && focusRingStyle(c.ink),
          ]}>
          {avatar}
          {compact ? null : (
            <>
              <Text numberOfLines={1} style={[styles.name, { color: c.ink }]}>
                {displayName}
              </Text>
              <ChevronsUpDown size={16} color={c.muted} strokeWidth={1.75} />
            </>
          )}
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close account menu" onPress={close} style={StyleSheet.absoluteFill} />
        {position ? (
          <View
            role="menu"
            accessibilityViewIsModal
            style={[
              styles.menu,
              {
                left: position.left,
                bottom: position.bottom,
                width: position.width,
                backgroundColor: c.card,
                borderColor: c.rim,
                shadowColor: c.shadow,
              },
              glassSurface(glass, c.card, dark, 'strong'),
            ]}>
            <GlassBackdrop mode={glass} dark={dark} />
            <Text numberOfLines={1} style={[styles.email, { color: c.muted }]}>
              {profile.email || 'Your Jarvis account'}
            </Text>
            <UsageMeter usage={usage} />
            <View style={[styles.divider, { backgroundColor: c.rim }]} />
            <MenuRow label="Settings" icon={Settings} touch={!canHover} hint={Platform.OS === 'web' ? shortcutLabel(',') : undefined} onPress={() => goTo('/settings')} />
            <MenuRow label="Terms of Use" icon={FileText} touch={!canHover} onPress={() => goTo('/terms')} />
            <MenuRow label="Privacy Policy" icon={Shield} touch={!canHover} onPress={() => goTo('/privacy')} />
            <View style={[styles.divider, { backgroundColor: c.rim }]} />
            <MenuRow label="Log out" icon={LogOut} touch={!canHover} onPress={confirmLogOut} />
          </View>
        ) : null}
      </Modal>
    </>
  );
}

function MenuRow({
  label,
  icon: Icon,
  onPress,
  touch,
  hint,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  touch: boolean;
  /** a keyboard shortcut, shown at the right end with a mouse (never on touch screens) */
  hint?: string;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      role="menuitem"
      aria-label={label}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.row,
        { minHeight: touch ? 44 : 36 },
        (hovered || pressed) && { backgroundColor: c.field },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Icon size={18} color={c.ink} strokeWidth={1.75} />
      <Text style={[styles.rowLabel, { color: c.ink }]}>{label}</Text>
      {hint && !touch ? <Text style={[styles.rowHint, { color: c.muted }]}>{hint}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  account: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, borderRadius: 8, borderCurve: 'continuous' },
  compactAnchor: { alignSelf: 'center' },
  compact: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 32, height: 32, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: FONT.medium, fontSize: 14 },
  name: { flex: 1, minWidth: 0, fontFamily: FONT.medium, fontSize: 14, lineHeight: 19 },
  menu: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: 'continuous',
    padding: 6,
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  email: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, borderRadius: 8, borderCurve: 'continuous' },
  rowLabel: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 19 },
  rowHint: { marginLeft: 'auto', paddingLeft: 16, fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4, marginHorizontal: 6 },
});
