import { router } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import {
  AuthLink,
  AuthMessage,
  AuthShell,
  AuthText,
  Field,
  PasswordField,
  PrimaryButton,
} from "@/components/auth/auth-ui";
import { CaptchaCancelled, useCaptcha } from "@/components/auth/captcha";
import { AGREEMENT_VERSION, AgreementSheet } from "@/components/auth/agreement-sheet";
import { usePip } from "@/components/pip/use-pip";
import { getAuthRedirectUrl } from "@/lib/auth-redirect";
import { passwordHint, passwordOk } from "@/lib/password-rules";
import { isSupabaseConfigured, supabase, supabaseSignupClient } from "@/lib/supabase";

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterScreen() {
  const pip = usePip();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [mismatch, setMismatch] = useState(false);
  // the agreement opens after the form checks out; nothing is created until you agree
  const [agreementOpen, setAgreementOpen] = useState(false);
  const { captcha, getToken } = useCaptcha();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);
  const ready = EMAIL_OK.test(email.trim()) && passwordOk(password) && password === confirm;
  // what the password still needs (8+ characters, a lowercase and uppercase letter, a number), shown while typing
  const needs = password.length > 0 ? passwordHint(password) : "";

  const fail = (message: string) => {
    setError(message);
    pip.error();
  };

  // "Create account": check the form, then ask for agreement before creating anything
  const submit = () => {
    if (loading || done) return;
    setError("");
    if (!isSupabaseConfigured) return fail("Add your Supabase URL and publishable key to the local .env file first.");
    if (!EMAIL_OK.test(email.trim())) return fail("Enter a full email address, like you@example.com.");
    if (!passwordOk(password)) return fail(`Your password needs more. ${passwordHint(password)}`);
    if (password !== confirm) {
      setMismatch(true);
      return fail("Your passwords do not match.");
    }
    setAgreementOpen(true);
  };

  const disagree = () => {
    setAgreementOpen(false);
    pip.setStatus("idle");
    setError("You didn\u2019t agree, so no account was created.");
  };

  // "Agree and continue": create the account, record the agreement on it, and go home when it's ready to use
  const createAccount = async () => {
    setLoading(true);
    pip.setStatus("loading");
    try {
      let emailRedirectTo: string | undefined;
      try {
        emailRedirectTo = getAuthRedirectUrl();
      } catch {
        // Local web dev has no public callback; Supabase falls back to its Site URL.
      }
      // close the agreement first so the security check (Cloudflare Turnstile, usually invisible) can show if it needs to
      setAgreementOpen(false);
      const captchaToken = await getToken();
      const { data, error: signUpError } = await supabaseSignupClient.auth.signUp({
        email: email.trim(),
        password,
        options: {
          captchaToken,
          ...(emailRedirectTo ? { emailRedirectTo } : {}),
          data: { agreement_version: AGREEMENT_VERSION, agreed_at: new Date().toISOString() },
        },
      });
      if (signUpError) throw signUpError;
      setAgreementOpen(false);
      setDone(true);
      pip.setStatus("success");
      // signed straight in when the project doesn't ask for email confirmation; otherwise check your email first
      if (data.session) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
        if (!sessionError) {
          setTimeout(() => router.replace("/"), 700);
          return;
        }
      }
      setTimeout(
        () => router.replace({ pathname: "/login", params: { signup: data.session ? "created" : "confirm" } }),
        900,
      );
    } catch (e) {
      setAgreementOpen(false);
      pip.setStatus("idle");
      if (e instanceof CaptchaCancelled) {
        setError(e.message);
        return;
      }
      fail(e instanceof Error ? e.message : "Unable to create your account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create account" pip={pip} ready={ready && !loading && !done}>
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
        onChangeText={(text) => {
          setPassword(text);
          setMismatch(false);
        }}
        placeholder="8+ characters, Aa and 1"
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      <PasswordField
        ref={confirmRef}
        label="Confirm password"
        value={confirm}
        error={mismatch ? "No match" : undefined}
        onChangeText={(text) => {
          setConfirm(text);
          setMismatch(false);
        }}
        onBlur={() => {
          if (confirm && password && confirm !== password) {
            setMismatch(true);
            pip.error();
          }
        }}
        placeholder="Type it again"
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {needs && !error ? <AuthMessage>{needs}</AuthMessage> : null}
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <PrimaryButton
        title="Create account"
        loadingLabel="Creating"
        onPress={submit}
        loading={loading}
        done={done ? "Account created" : undefined}
      />
      <View style={styles.row}>
        <AuthText>Already have an account?</AuthText>
        <AuthLink onPress={() => router.replace("/login")}>Sign in</AuthLink>
      </View>
      {captcha}
      <AgreementSheet
        visible={agreementOpen}
        busy={loading}
        onAgree={() => void createAccount()}
        onDisagree={disagree}
        onOpenDocument={(document) => {
          // the sheet closes so the page can show; tap Create account again to come back to it
          setAgreementOpen(false);
          router.push(document === "terms" ? "/terms" : "/privacy");
        }}
      />
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 6, flexWrap: "wrap" },
});
