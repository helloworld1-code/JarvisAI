import { useState, useSyncExternalStore, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View, useColorScheme, type TextInputProps,
} from 'react-native';
import { GlassSurface } from '@/components/glass-surface';
import { useAppearancePreferences } from '@/context/appearance-preferences';

const subscribeHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

export function useStableColorScheme() {
  const scheme = useColorScheme();
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    getHydratedSnapshot,
    getServerHydratedSnapshot,
  );
  return hydrated ? scheme : 'light';
}

const palette = {
  light: { page: '#F4F6FB', panel: '#FFFFFF', text: '#171923', muted: '#74798A', border: '#E1E5EF', field: '#FFFFFF', primary: '#4169E8', soft: '#EEF2FF', danger: '#C43D4D' },
  dark: { page: '#000000', panel: '#191B23', text: '#F4F5FA', muted: '#A6AABD', border: '#343846', field: '#20232D', primary: '#8298FF', soft: '#272E49', danger: '#FF8793' },
};

function withAlpha(hex: string, alpha: number) {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const dark = useStableColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  const { accentTokens } = useAppearancePreferences();
  return <KeyboardAvoidingView style={[styles.page, { backgroundColor: c.page }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.glow, styles.glowTop, { backgroundColor: withAlpha(accentTokens.accent, dark ? 0.18 : 0.12) }]} />
      <View style={[styles.glow, styles.glowLower, { backgroundColor: withAlpha(accentTokens.accent, dark ? 0.12 : 0.08) }]} />
    </View>
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <GlassSurface
        dark={dark}
        accent={accentTokens.accent}
        fallbackColor={c.panel}
        style={[styles.panel, { borderColor: c.border }]}>
        <Image source={require('../../../assets/images/jarvis-logo.png')} style={styles.logoImage} resizeMode="contain" />
        <Text style={[styles.heading, { color: c.text }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: c.muted }]}>{subtitle}</Text>
        <View style={styles.content}>{children}</View>
      </GlassSurface>
    </ScrollView>
  </KeyboardAvoidingView>;
}

type FieldProps = TextInputProps & { label: string; ref?: Ref<ComponentRef<typeof TextInput>> };

export function Field({ label, ...props }: FieldProps) {
  const dark = useStableColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <View style={styles.fieldWrap}>
    <Text style={[styles.label, { color: c.text }]}>{label}</Text>
    <TextInput placeholderTextColor={c.muted} {...props} style={[styles.input, { color: c.text, backgroundColor: c.field, borderColor: c.border }, props.style]} />
  </View>;
}

export function PasswordField({ label, ...props }: FieldProps) {
  const [visible, setVisible] = useState(false);
  const dark = useStableColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <View style={styles.fieldWrap}>
    <Text style={[styles.label, { color: c.text }]}>{label}</Text>
    <View style={[styles.passwordRow, { backgroundColor: c.field, borderColor: c.border }]}>
      <TextInput {...props} secureTextEntry={!visible} placeholderTextColor={c.muted} style={[styles.passwordInput, { color: c.text }]} />
      <Pressable onPress={() => setVisible(!visible)} hitSlop={10}><Text style={[styles.toggle, { color: c.primary }]}>{visible ? 'Hide' : 'Show'}</Text></Pressable>
    </View>
  </View>;
}

export function PrimaryButton({ title, onPress, loading = false, disabled = false }: { title: string; onPress: () => void; loading?: boolean; disabled?: boolean }) {
  const dark = useStableColorScheme() === 'dark';
  const { accentTokens } = useAppearancePreferences();
  return <Pressable onPress={onPress} disabled={disabled || loading} style={({ pressed }) => [styles.primary, { backgroundColor: accentTokens.accent, opacity: disabled ? 0.55 : pressed ? 0.85 : 1 }]}>
    {loading ? <ActivityIndicator color={dark ? '#11131A' : '#FFFFFF'} /> : <Text style={[styles.primaryText, { color: dark ? '#11131A' : '#FFFFFF' }]}>{title}</Text>}
  </Pressable>;
}

export function AuthLink({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  const { accentTokens } = useAppearancePreferences();
  return <Pressable onPress={onPress} hitSlop={8}><Text style={{ color: accentTokens.accent, fontSize: 14, fontWeight: '700' }}>{children}</Text></Pressable>;
}

export function AuthMessage({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const dark = useStableColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <Text style={{ color: error ? c.danger : c.muted, fontSize: 13, lineHeight: 19 }}>{children}</Text>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  glow: { position: 'absolute', width: 300, height: 300, borderRadius: 150 },
  glowTop: { top: -150, right: -110 },
  glowLower: { top: '58%', left: -215, width: 350, height: 350, borderRadius: 175 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  panel: { width: '100%', maxWidth: 460, borderWidth: 1, borderRadius: 28, paddingHorizontal: 26, paddingVertical: 30 },
  logoImage: { width: 76, height: 76, alignSelf: 'center', marginBottom: 22 },
  heading: { fontSize: 28, fontWeight: '700', textAlign: 'center', letterSpacing: -0.5 },
  subtitle: { fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 8, marginBottom: 26 },
  content: { gap: 16 },
  fieldWrap: { gap: 8 },
  label: { fontSize: 13, fontWeight: '600' },
  input: { minHeight: 54, borderWidth: 1, borderRadius: 14, paddingHorizontal: 15, fontSize: 15 },
  passwordRow: { minHeight: 54, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingRight: 15 },
  passwordInput: { flex: 1, paddingHorizontal: 15, fontSize: 15, minHeight: 52 },
  toggle: { fontSize: 13, fontWeight: '700' },
  primary: { minHeight: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  primaryText: { fontSize: 15, fontWeight: '700' },
});
