import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Linking, StyleSheet, TextInput, View } from "react-native";

import {
  AuthLink,
  AuthMessage,
  AuthShell,
  Field,
  PasswordField,
  PrimaryButton,
} from "@/components/auth/auth-ui";
import { CaptchaCancelled, useCaptcha } from "@/components/auth/captcha";
import { SocialButtons, type SocialProvider } from "@/components/auth/social-buttons";
import { usePip } from "@/components/pip/use-pip";
import { authErrorMessage, captchaHeaders, fetchSocialProviders, startSocialSignIn, visibleSocialProviders } from "@/lib/auth-flow";
import { authClient } from "@/lib/auth-client";
import { clearReturnTo, peekReturnTo } from "@/lib/return-to";

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
  const { signup, verified, social, declined, mailbox } = useLocalSearchParams<{
    mailbox?: string;
    signup?: string;
    verified?: string;
    social?: string;
    declined?: string;
  }>();
  const pip = usePip();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  // the app may move on by itself once you're signed in (to home, or back to the page that sent you here)
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const [error, setError] = useState("");
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const ready = EMAIL_OK.test(email.trim()) && password.length > 0;

  const { captcha, getToken } = useCaptcha();
  // Google and GitHub: whether the server offers them, and whether it's starting
  const [providers, setProviders] = useState<SocialProvider[]>([]);
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);
  useEffect(() => {
    let active = true;
    void fetchSocialProviders().then((list) => {
      if (active) setProviders(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const continueWith = async (provider: SocialProvider) => {
    if (loading || socialBusy) return;
    setError("");
    setSocialBusy(provider);
    pip.setStatus("loading");
    const problem = await startSocialSignIn(provider, providers);
    setSocialBusy(null);
    pip.setStatus("idle");
    if (problem) {
      setError(problem);
      pip.error();
    }
  };

  const submit = async () => {
    if (loading || done) return;
    setError("");
    setLoading(true);
    pip.setStatus("loading");
    try {
      // Cloudflare Turnstile; usually invisible
      const captchaToken = await getToken();
      const { error: signInError } = await authClient.signIn.email({
        email: email.trim(),
        password,
        fetchOptions: { headers: captchaHeaders(captchaToken) },
      });
      if (signInError) throw new Error(authErrorMessage(signInError, "Unable to sign in."));
      // hearts for a moment; the root layout then opens the app
      setDone(true);
      pip.setStatus("success");
      setTimeout(() => {
        if (!mounted.current) return;
        // back to the page that sent you here (the Jarvis CLI's connect page), or home
        const back = peekReturnTo();
        clearReturnTo();
        router.replace((back ?? "/") as Href);
      }, 700);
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
      {signup === "confirm" && mailbox === "gmail" ? (
        <View style={styles.center}>
          <AuthLink onPress={() => void Linking.openURL("https://mail.google.com/mail/u/0/#inbox")}>Open Gmail</AuthLink>
        </View>
      ) : null}
      {verified ? <AuthMessage success>Email confirmed. Sign in with your email and password.</AuthMessage> : null}
      {social === "failed" && !error ? <AuthMessage error>That sign-in didn’t finish. Please try again.</AuthMessage> : null}
      {declined ? <AuthMessage>You didn’t agree, so no account was created.</AuthMessage> : null}
      {error ? <AuthMessage error>{error}</AuthMessage> : null}
      <PrimaryButton title="Sign in" onPress={() => void submit()} loading={loading} done={done ? "Welcome back" : undefined} />
      <View style={styles.center}>
        <AuthLink onPress={() => router.push("/register")}>Create account</AuthLink>
      </View>
      <SocialButtons providers={visibleSocialProviders(providers)} onPress={(provider) => void continueWith(provider)} busy={socialBusy} />
      {captcha}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgot: { alignItems: "flex-end", marginTop: -2, marginRight: 6 },
  center: { alignItems: "center", marginTop: 6 },
});
