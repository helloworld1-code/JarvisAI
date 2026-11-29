import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import {
  AuthLink,
  AuthMessage,
  AuthShell,
  Field,
  PasswordField,
  PrimaryButton,
} from "@/components/auth/auth-ui";
import { CaptchaCancelled, useCaptcha } from "@/components/auth/captcha";
import { usePip } from "@/components/pip/use-pip";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
  const { signup } = useLocalSearchParams<{ signup?: string }>();
  const pip = usePip();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const ready = EMAIL_OK.test(email.trim()) && password.length > 0;

  const { captcha, getToken } = useCaptcha();

  const submit = async () => {
    if (loading || done) return;
    setError("");
    if (!isSupabaseConfigured) {
      setError("Add your Supabase URL and publishable key to the local .env file first.");
      pip.error();
      return;
    }
    setLoading(true);
    pip.setStatus("loading");
    try {
      // Cloudflare Turnstile (Supabase Attack Protection); usually invisible
      const captchaToken = await getToken();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken },
      });
      if (signInError) throw signInError;
      // hearts for a moment; the root layout then opens the app
      setDone(true);
      pip.setStatus("success");
      setTimeout(() => router.replace("/"), 700);
    } catch (e) {
      pip.setStatus("idle");
      if (!(e instanceof CaptchaCancelled)) pip.error();
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Welcome back" pip={pip} ready={ready && !loading && !done}>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <PasswordField
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Your password"
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      <View style={styles.forgot}>
        <AuthLink onPress={() => router.push("/forgot-password")}>Forgot password?</AuthLink>
      </View>
      {signup === "created" ? <AuthMessage success>Account created. Sign in with your email and password.</AuthMessage> : null}
      {signup === "confirm" ? (
        <AuthMessage>Account created. Open the confirmation link we emailed you, then sign in.</AuthMessage>
      ) : null}
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <PrimaryButton title="Sign in" onPress={() => void submit()} loading={loading} done={done ? "Welcome back" : undefined} />
      <View style={styles.center}>
        <AuthLink onPress={() => router.push("/register")}>Create account</AuthLink>
      </View>
      {captcha}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgot: { alignItems: "flex-end", marginTop: -2, marginRight: 6 },
  center: { alignItems: "center", marginTop: 6 },
});
