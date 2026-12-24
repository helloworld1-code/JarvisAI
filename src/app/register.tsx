import { router } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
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
import { SocialButtons, type SocialProvider } from "@/components/auth/social-buttons";
import { usePip } from "@/components/pip/use-pip";
import { useAfterClose } from "@/hooks/use-after-close";
import {
  appLink,
  authErrorMessage,
  captchaHeaders,
  fetchSocialProviders,
  rememberAgreement,
  startSocialSignIn,
  visibleSocialProviders,
} from "@/lib/auth-flow";
import { authClient } from "@/lib/auth-client";
import { passwordHint, passwordOk } from "@/lib/password-rules";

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
  // it closes before anything else opens: the security check (Cloudflare Turnstile, usually invisible) or the browser
  // for Google and GitHub
  const agreement = useAfterClose(() => setAgreementOpen(false));
  const { captcha, getToken } = useCaptcha();
  // Google and GitHub: whether the server offers them, whether it's waiting for your agreement, and whether it's starting
  const [providers, setProviders] = useState<SocialProvider[]>([]);
  const [pendingSocial, setPendingSocial] = useState<SocialProvider | null>(null);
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
    if (!EMAIL_OK.test(email.trim())) return fail("Enter a full email address, like you@example.com.");
    if (!passwordOk(password)) return fail(`Your password needs more. ${passwordHint(password)}`);
    if (password !== confirm) {
      setMismatch(true);
      return fail("Your passwords do not match.");
    }
    setPendingSocial(null);
    setAgreementOpen(true);
  };

  // Google and GitHub: agree to the Terms first, as with email
  const chooseSocial = (provider: SocialProvider) => {
    if (loading || socialBusy) return;
    setError("");
    setPendingSocial(provider);
    setAgreementOpen(true);
  };

  const continueWithSocial = async (provider: SocialProvider) => {
    setSocialBusy(provider);
    pip.setStatus("loading");
    // recorded on the new account when you come back, so the agreement isn't asked for twice
    await rememberAgreement(AGREEMENT_VERSION);
    const problem = await startSocialSignIn(provider, providers);
    setSocialBusy(null);
    pip.setStatus("idle");
    if (problem) fail(problem);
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
      const captchaToken = await getToken();
      const signUp = {
        email: email.trim(),
        password,
        // a name to start with; you can change it in Edit profile
        name: email.trim().split("@")[0] ?? "Jarvis user",
        // where the confirmation link brings you back to
        callbackURL: appLink("/verified"),
        // the Terms version you agreed to; the server records it with its own timestamp (not an account field, so
        // Better Auth's types don't list it)
        agreement: AGREEMENT_VERSION,
        fetchOptions: { headers: captchaHeaders(captchaToken) },
      };
      const { error: signUpError } = await authClient.signUp.email(signUp as Parameters<typeof authClient.signUp.email>[0]);
      if (signUpError) throw new Error(authErrorMessage(signUpError, "Unable to create your account."));
      setDone(true);
      pip.setStatus("success");
      // the account opens once you confirm your email
      // Gmail addresses get a button straight to Gmail to click the confirmation link
      const gmail = /@(gmail|googlemail)\.com$/i.test(email.trim());
      setTimeout(() => router.replace({ pathname: "/login", params: { signup: "confirm", ...(gmail ? { mailbox: "gmail" } : {}) } }), 900);
    } catch (e) {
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
      <SocialButtons providers={visibleSocialProviders(providers)} onPress={chooseSocial} busy={socialBusy} />
      {captcha}
      <AgreementSheet
        visible={agreementOpen}
        busy={loading}
        onAgree={() => agreement.run(() => void (pendingSocial ? continueWithSocial(pendingSocial) : createAccount()))}
        onDismissed={agreement.onDismissed}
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
