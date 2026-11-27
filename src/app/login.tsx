import {
  AuthLink,
  AuthMessage,
  AuthShell,
  Field,
  PasswordField,
  PrimaryButton,
  useStableColorScheme,
} from "@/components/auth/auth-ui";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { Text, TextInput, View } from "react-native";

export default function LoginScreen() {
  const { signup } = useLocalSearchParams<{ signup?: string }>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const dark = useStableColorScheme() === "dark";
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (loading) return;
    setError("");
    if (!isSupabaseConfigured) {
      setError(
        "Add your Supabase URL and publishable key to the local .env file first.",
      );
      return;
    }
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;
      router.replace("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Sign in"
      subtitle="Access your AI software engineer workspace."
    >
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
        placeholder="Enter your password"
        autoCapitalize="none"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
        <AuthLink onPress={() => router.push("/forgot-password")}>
          Forgot Password?
        </AuthLink>
      </View>
      {signup === "created" ? (
        <AuthMessage>
          Account created. Sign in with your email and password.
        </AuthMessage>
      ) : signup === "confirm" ? (
        <AuthMessage>
          Account created. Open the confirmation link we emailed you, then sign
          in with your email and password.
        </AuthMessage>
      ) : null}
      <PrimaryButton title="Login" onPress={submit} loading={loading} />
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <View
        style={{
          flexDirection: "row",
          justifyContent: "center",
          gap: 6,
          flexWrap: "wrap",
          marginTop: 8,
        }}
      >
        <Text style={{ color: dark ? "#C3C6D7" : "#434655", fontSize: 16 }}>
          Don&apos;t have an account?
        </Text>
        <AuthLink onPress={() => router.push("/register")}>Sign Up</AuthLink>
      </View>
    </AuthShell>
  );
}
