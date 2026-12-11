import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useCompact } from '@/components/auth/auth-ui';
import { GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';
import { LoadingDots } from '@/components/loading/loading-dots';

export type SocialProvider = 'google' | 'github';

/** Google's four-colour "G", as published in Google's sign-in branding guidelines (unaltered shapes and colours) */
export function GoogleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

/** GitHub's mark (the Invertocat), as published in GitHub's logo guidelines: one colour, black on light, white on dark */
export function GitHubLogo({ size = 20, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <Path
        fill={color}
        fillRule="evenodd"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
      />
    </Svg>
  );
}

const LABEL: Record<SocialProvider, string> = { google: 'Continue with Google', github: 'Continue with GitHub' };

function SocialButton({ provider, onPress, busy, disabled }: { provider: SocialProvider; onPress: () => void; busy: boolean; disabled: boolean }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const compact = useCompact();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={LABEL[provider]}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && { height: 46 },
        { backgroundColor: c.card, borderColor: c.rim },
        glassSurface(glass, c.card, dark),
        pressed && (glass === 'none' ? { opacity: 0.75 } : glassPressed),
        disabled && !busy && { opacity: 0.5 },
      ]}>
      <GlassBackdrop mode={glass} dark={dark} />
      {busy ? (
        <LoadingDots color={c.ink} />
      ) : provider === 'github' ? (
        <GitHubLogo color={dark ? '#FFFFFF' : '#000000'} />
      ) : (
        <GoogleLogo />
      )}
      <Text style={[styles.label, { color: c.ink }]}>{LABEL[provider]}</Text>
    </Pressable>
  );
}

/**
 * An "or" line, then "Continue with Google" and "Continue with GitHub", each with its own logo before its name. Goes
 * below the screen's main button (Sign in, Create account).
 */
export function SocialButtons({
  providers = ['google'],
  onPress,
  busy = null,
}: {
  providers?: SocialProvider[];
  onPress: (provider: SocialProvider) => void;
  busy?: SocialProvider | null;
}) {
  const c = usePipColors();
  if (providers.length === 0) return null;
  return (
    <View style={styles.group}>
      <View style={styles.divider} aria-hidden>
        <View style={[styles.line, { backgroundColor: c.rim }]} />
        <Text style={[styles.or, { color: c.faint }]}>or</Text>
        <View style={[styles.line, { backgroundColor: c.rim }]} />
      </View>
      {providers.map((provider) => (
        <SocialButton key={provider} provider={provider} busy={busy === provider} disabled={busy !== null} onPress={() => onPress(provider)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  button: {
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 20,
  },
  label: { fontFamily: FONT.medium, fontSize: 16 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4, marginBottom: 2 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  or: { fontFamily: FONT.regular, fontSize: 13 },
});
