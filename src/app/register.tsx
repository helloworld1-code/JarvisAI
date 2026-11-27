import {
  AuthLink,
  AuthMessage,
  AuthShell,
  Field,
  PasswordField,
  PrimaryButton,
  useStableColorScheme,
} from "@/components/auth/auth-ui";
import { getAuthRedirectUrl } from "@/lib/auth-redirect";
import { isSupabaseConfigured, supabaseSignupClient } from "@/lib/supabase";
import { router } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { Text, TextInput, View } from "react-native";

export default function RegisterScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const dark = useStableColorScheme() === "dark";
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (loading) return;
    setError("");
    if (!isSupabaseConfigured) {
      setError(
        "Add your Supabase URL and publishable key to the local .env file first.",
      );
      return;
    }
    if (!email.trim()) {
      setError("Enter your email address.");
      return;
    }
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Your passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      let emailRedirectTo: string | undefined;
      try {
        emailRedirectTo = getAuthRedirectUrl();
      } catch {
        // Local web dev has no public callback; Supabase falls back to its Site URL.
      }
      const { data, error: signUpError } =
        await supabaseSignupClient.auth.signUp({
          email: email.trim(),
          password,
          options: emailRedirectTo ? { emailRedirectTo } : undefined,
        });
      if (signUpError) throw signUpError;
      router.replace({
        pathname: "/login",
        params: { signup: data.session ? "created" : "confirm" },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create your account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create account" subtitle="Set up your Jarvis workspace.">
      <Field
        label="Email Address"
        value={email}
        onChangeText={setEmail}
        placeholder="Enter your email address"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <PasswordField
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Create a password"
        autoCapitalize="none"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      <PasswordField
        ref={confirmRef}
        label="Confirm Password"
        value={confirm}
        onChangeText={setConfirm}
        placeholder="Re-enter your password"
        autoCapitalize="none"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <PrimaryButton
        title="Create Account"
        onPress={submit}
        loading={loading}
      />
      <View
        style={{
          flexDirection: "row",
          justifyContent: "center",
          gap: 6,
          flexWrap: "wrap",
          marginTop: 8,
        }}
      >
        <Text style={{ color: dark ? "#C3C6D7" : "#434655", fontSize: 14 }}>
          Already have an account?
        </Text>
        <AuthLink onPress={() => router.replace("/login")}>Sign In</AuthLink>
      </View>
    </AuthShell>
  );
}
