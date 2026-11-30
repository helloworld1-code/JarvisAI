import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { FONT, usePipColors } from '@/theme/pip';

export type SocialProvider = 'google' | 'facebook';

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

/** Facebook's logo: the white "f" in the Facebook-blue circle (#0866FF, Meta's current brand colour) */
export function FacebookLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {/* white behind the cut-out "f" so it stays white on dark backgrounds */}
      <Circle cx={12} cy={12} r={11} fill="#FFFFFF" />
      <Path
        fill="#0866FF"
        d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"
      />
    </Svg>
  );
}

const LABEL: Record<SocialProvider, string> = { google: 'Continue with Google', facebook: 'Continue with Facebook' };

function SocialButton({ provider, onPress, busy, disabled }: { provider: SocialProvider; onPress: () => void; busy: boolean; disabled: boolean }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={LABEL[provider]}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: c.card, borderColor: c.rim },
        glassSurface(glass, c.card, dark),
        pressed && (glass === 'none' ? { opacity: 0.75 } : glassPressed),
        disabled && !busy && { opacity: 0.5 },
      ]}>
      <GlassBackdrop mode={glass} dark={dark} />
      {busy ? <ActivityIndicator color={c.ink} /> : provider === 'google' ? <GoogleLogo /> : <FacebookLogo />}
      <Text style={[styles.label, { color: c.ink }]}>{LABEL[provider]}</Text>
    </Pressable>
  );
}

/**
 * An "or" line, then "Continue with Google" and "Continue with Facebook", each with the company's own logo before its
 * name. Goes below the screen's main button (Sign in, Create account).
 */
export function SocialButtons({
  providers = ['google', 'facebook'],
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
