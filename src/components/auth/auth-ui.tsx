import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View, useColorScheme, type TextInputProps,
} from 'react-native';

const palette = {
  light: { page: '#F4F6FB', panel: '#FFFFFF', text: '#171923', muted: '#74798A', border: '#E1E5EF', field: '#FFFFFF', primary: '#4169E8', soft: '#EEF2FF', danger: '#C43D4D' },
  dark: { page: '#000000', panel: '#191B23', text: '#F4F5FA', muted: '#A6AABD', border: '#343846', field: '#20232D', primary: '#8298FF', soft: '#272E49', danger: '#FF8793' },
};

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const dark = useColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <KeyboardAvoidingView style={[styles.page, { backgroundColor: c.page }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={[styles.panel, { backgroundColor: c.panel, borderColor: c.border }]}>
        <View style={[styles.logoMark, { backgroundColor: c.soft }]}><Text style={[styles.logoGlyph, { color: c.primary }]}>J</Text></View>
        <Text style={[styles.brand, { color: c.text }]}>JARVIS</Text>
        <Text style={[styles.heading, { color: c.text }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: c.muted }]}>{subtitle}</Text>
        <View style={styles.content}>{children}</View>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const dark = useColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <View style={styles.fieldWrap}>
    <Text style={[styles.label, { color: c.text }]}>{label}</Text>
    <TextInput placeholderTextColor={c.muted} {...props} style={[styles.input, { color: c.text, backgroundColor: c.field, borderColor: c.border }, props.style]} />
  </View>;
}

export function PasswordField({ label, ...props }: TextInputProps & { label: string }) {
  const [visible, setVisible] = useState(false);
  const dark = useColorScheme() === 'dark';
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
  const dark = useColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <Pressable onPress={onPress} disabled={disabled || loading} style={({ pressed }) => [styles.primary, { backgroundColor: c.primary, opacity: disabled ? 0.55 : pressed ? 0.85 : 1 }]}>
    {loading ? <ActivityIndicator color={dark ? '#11131A' : '#FFFFFF'} /> : <Text style={[styles.primaryText, { color: dark ? '#11131A' : '#FFFFFF' }]}>{title}</Text>}
  </Pressable>;
}

export function AuthLink({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  const dark = useColorScheme() === 'dark';
  return <Pressable onPress={onPress} hitSlop={8}><Text style={{ color: palette[dark ? 'dark' : 'light'].primary, fontSize: 14, fontWeight: '700' }}>{children}</Text></Pressable>;
}

export function AuthDivider({ label }: { label: string }) {
  const dark = useColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <View style={styles.dividerRow}><View style={[styles.divider, { backgroundColor: c.border }]} /><Text style={[styles.dividerText, { color: c.muted }]}>{label}</Text><View style={[styles.divider, { backgroundColor: c.border }]} /></View>;
}

export function SocialButtons({ onGooglePress, googleLoading = false }: { onGooglePress: () => void; googleLoading?: boolean }) {
  const dark = useColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <View style={styles.socialWrap}>
    <Pressable onPress={onGooglePress} disabled={googleLoading} style={[styles.socialButton, { borderColor: c.border, backgroundColor: c.field, opacity: googleLoading ? 0.65 : 1 }]}>
      {googleLoading ? <ActivityIndicator color={c.primary} /> : <Text style={[styles.socialText, { color: c.text }]}>G  Continue with Google</Text>}
    </Pressable>
    <View style={[styles.socialButton, { borderColor: c.border, backgroundColor: c.field, opacity: 0.45 }]}><Text style={[styles.socialText, { color: c.text }]}>Apple  (Not configured)</Text></View>
  </View>;
}

export function AuthMessage({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const dark = useColorScheme() === 'dark';
  const c = palette[dark ? 'dark' : 'light'];
  return <Text style={{ color: error ? c.danger : c.muted, fontSize: 13, lineHeight: 19 }}>{children}</Text>;
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  panel: { width: '100%', maxWidth: 460, borderWidth: 1, borderRadius: 28, paddingHorizontal: 26, paddingVertical: 30 },
  logoMark: { width: 48, height: 48, borderRadius: 16, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  logoGlyph: { fontSize: 27, fontWeight: '800' },
  brand: { textAlign: 'center', fontSize: 11, letterSpacing: 3, fontWeight: '800', marginBottom: 20 },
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
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 2 },
  divider: { flex: 1, height: 1 },
  dividerText: { fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  socialWrap: { gap: 10 },
  socialButton: { minHeight: 50, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  socialText: { fontSize: 14, fontWeight: '600' },
});
