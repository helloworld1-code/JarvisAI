import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { DefaultTheme, Stack, ThemeProvider, router, useSegments, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Inter_400Regular, Inter_400Regular_Italic, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono";
import { PALETTE, useHydrated } from "@/theme/pip";
import { AppDialogHost, appAlert } from "@/components/app-dialog";
import { AGREEMENT_VERSION, AgreementSheet } from "@/components/auth/agreement-sheet";
import { useStableColorScheme } from "@/components/auth/auth-ui";
import { AppearancePreferencesProvider, useThemePreference } from "@/context/appearance-preferences";
import { GlassEffectProvider } from "@/context/glass-effect";
import { SavedRepliesProvider } from "@/context/saved-replies";
import { apiJson } from "@/lib/api";
import { recordAgreement, takeRememberedAgreement } from "@/lib/auth-flow";
import { authClient } from "@/lib/auth-client";
import { useTakeOverVerifiedSignIn } from "@/lib/auth-tabs";
import { setPreferencesUser } from "@/lib/preferences";
import { clearReturnTo, peekReturnTo } from "@/lib/return-to";
import { wakeUp } from "@/lib/waking";
import { PipLoader } from "@/components/loading/pip-loader";
import { DataView } from "@/components/loading/data-view";
import { OVERLAY_TITLE_BAR, dragRegion, followAppTheme, setAppScheme, useAppScheme, useDesktopChrome, useSeeThroughPage } from "@/hooks/use-desktop-chrome";
import { sessionUnanswered, useSessionScreens } from "@/hooks/use-session-screens";

// The desktop app with a see-through window (macOS vibrancy, Windows 11 Mica): screens draw their own colour, so only
// the home screen's sidebar shows the window's material
const SEE_THROUGH_THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: "transparent" } };

// iPhones: Settings is a screen like the others. Over a see-through window iOS would show every screen opened from it
// (Profile, the Terms) as a card that starts too low
const SETTINGS_IS_A_WINDOW = !(Platform.OS === "ios" && !Platform.isPad);

export default function RootLayout() {
  const scheme = useStableColorScheme();
  const hydrated = useHydrated();
  const segments = useSegments();
  const currentRoute = String(segments[0] ?? "");
  // the agreement steps aside while you read the Terms or Privacy Policy from it
  const readingDocument = currentRoute === "terms" || currentRoute === "privacy";
  // your session on JarvisAI's server (on phones a saved copy opens the app offline too)
  const { data: session, error: sessionError, isPending, refetch } = authClient.useSession();
  const signedIn = Boolean(session);
  // the server is still starting, so nobody knows yet whether you're signed in: ask again until it answers
  const unanswered = !signedIn && !isPending && sessionUnanswered(sessionError, Platform.OS);
  useEffect(() => {
    if (!unanswered) return;
    const timer = setTimeout(() => void refetch(), wakeUp.waitMs);
    return () => clearTimeout(timer);
  }, [unanswered, refetch]);
  // signed in while a page is waiting for you (the Jarvis CLI's connect page, when you went to sign in with email)
  const returnTo = signedIn && currentRoute !== "connect-desktop" ? peekReturnTo() : null;
  const sessionUserId = session?.user.id ?? null;
  const { ready: sessionReady, redirectTo, covered, waking, visit } = useSessionScreens({ isPending, unanswered, userId: sessionUserId, route: currentRoute, returnTo });
  // your settings on this device (the side Jarvis opens on, how Enter sends, what Jarvis knows about you)
  useEffect(() => {
    if (sessionReady) setPreferencesUser(sessionUserId);
  }, [sessionReady, sessionUserId]);
  // the app's type (Inter, and Geist Mono inside code blocks and diffs); if a font fails, the app still opens with the system font
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_400Regular_Italic,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    GeistMono_400Regular,
  });
  const fontsReady = fontsLoaded || Boolean(fontError);
  // the desktop app's window (macOS, Windows 11): its material behind the page, and on macOS the window buttons over it
  const chrome = useDesktopChrome();
  useSeeThroughPage(chrome.seeThrough);
  // this layout sits outside the appearance settings, so its own scheme is the system's: the title strip under the
  // macOS window buttons takes the theme the app shows instead
  const shownScheme = useAppScheme() ?? (scheme === "dark" ? "dark" : "light");

  const { width } = useWindowDimensions();

  // Everyone agrees to the current Terms of Use and Privacy Policy before using Jarvis. Email sign-ups agree while
  // creating the account; Google and GitHub sign-ups (and everyone, when the Terms change) agree here.
  const agreedVersion = session?.user.agreementVersion ?? null;
  const needsAgreement = signedIn && (agreedVersion ?? 0) < AGREEMENT_VERSION;
  const [agreementBusy, setAgreementBusy] = useState(false);
  const [checkedRemembered, setCheckedRemembered] = useState(false);

  // agreed on the create-account screen just before continuing with Google or GitHub: record it, don't ask again
  useEffect(() => {
    if (!needsAgreement || checkedRemembered) return;
    let active = true;
    void (async () => {
      const remembered = await takeRememberedAgreement();
      if (remembered === AGREEMENT_VERSION) {
        try {
          await recordAgreement(AGREEMENT_VERSION);
          await refetch();
        } catch {
          // asked for below instead
        }
      }
      if (active) setCheckedRemembered(true);
    })();
    return () => {
      active = false;
    };
  }, [needsAgreement, checkedRemembered, refetch]);

  const agree = async () => {
    setAgreementBusy(true);
    try {
      await recordAgreement(AGREEMENT_VERSION);
      await refetch();
    } catch (error) {
      appAlert("Couldn’t save that", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setAgreementBusy(false);
    }
  };

  const disagree = async () => {
    setAgreementBusy(true);
    try {
      // a brand-new account that never agreed (just made with Google or GitHub) is removed again
      if (agreedVersion === null) await apiJson("/api/me", { method: "DELETE", json: { confirm: "DELETE" } }).catch(() => undefined);
      await authClient.signOut().catch(() => undefined);
      router.replace({ pathname: "/login", params: agreedVersion === null ? { declined: "1" } : {} });
    } finally {
      setAgreementBusy(false);
    }
  };

  useEffect(() => {
    if (!redirectTo) return;
    if (redirectTo === peekReturnTo()) clearReturnTo();
    // the waiting page is always the connect page (lib/return-to.ts accepts nothing else)
    router.replace(redirectTo as Href);
  }, [redirectTo]);

  // macOS app: the page runs under the window buttons. The wide home screen draws its own title bar there (its sidebar
  // header and title bar leave room for the buttons and move the window); every other screen gets an empty title bar
  // strip to drag the window by. Settings opens over the home screen, so it adds none.
  const titleStrip = chrome.overlay && !(currentRoute === "(tabs)" && width >= 1024) && currentRoute !== "settings";

  // web: when you confirm your email in a new tab, the signed-out tab you left opens Jarvis
  useTakeOverVerifiedSignIn(sessionReady && !signedIn && currentRoute !== "verified", refetch);

  // the plain page with Pip's loading face (a light going round each LED ring eye, as on the sign-in screen), shown
  // while loading and over a screen you're about to be sent away from, such as the sign-in page once you're signed in
  // (so a signed-out visitor never glimpses the home screen before the sign-in page). In the page the server sends it
  // is see-through: the page behind it is already light or dark like the device (app/+html.tsx), while the app can't
  // know your own Light / Dark choice until it has loaded.
  const cover = (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: hydrated ? PALETTE[scheme === "dark" ? "dark" : "light"].page : "transparent",
        },
      ]}
    >
      <PipLoader />
      {/* under Pip, so he stays in the middle */}
      {waking ? (
        <Text accessibilityLiveRegion="polite" style={[styles.waking, { color: PALETTE[scheme === "dark" ? "dark" : "light"].muted }]}>
          Jarvis is waking up. This can take up to a minute.
        </Text>
      ) : null}
    </View>
  );

  return (
    <AppearancePreferencesProvider>
      <PageColorScheme />
      <GlassEffectProvider>
        <SavedRepliesProvider>
          {!sessionReady || !fontsReady ? (
            cover
          ) : (
            <>
              <StatusBar style={scheme === "dark" ? "light" : "dark"} />
              <ThemeProvider value={chrome.seeThrough ? SEE_THROUGH_THEME : DefaultTheme}>
                <View style={styles.app}>
                  {titleStrip ? (
                    <DataView
                      {...dragRegion(true)}
                      style={[styles.titleStrip, { backgroundColor: chrome.seeThrough ? "transparent" : PALETTE[shownScheme].page }]}
                    />
                  ) : null}
                  <Stack
                    key={visit}
                    screenOptions={{
                      headerShown: false,
                      contentStyle: {
                        backgroundColor: PALETTE[scheme === "dark" ? "dark" : "light"].page,
                      },
                      animation: "fade",
                    }}
                  >
                    <Stack.Screen name="index" />
                    {/* the desktop app's see-through window: the home screen colours its own thread and leaves its sidebar clear */}
                    <Stack.Screen name="(tabs)" options={chrome.seeThrough ? { contentStyle: { backgroundColor: "transparent" } } : undefined} />
                    <Stack.Screen name="login" />
                    <Stack.Screen name="register" />
                    <Stack.Screen name="forgot-password" />
                    <Stack.Screen name="reset-password" />
                    {/* on wide screens Settings is a window over the app, so the app stays drawn behind it (its own content
                        background is see-through, or the page colour would hide the chat; phones draw their own page) */}
                    <Stack.Screen
                      name="settings"
                      options={
                        SETTINGS_IS_A_WINDOW
                          ? { presentation: "transparentModal", animation: "fade", contentStyle: { backgroundColor: "transparent" } }
                          : undefined
                      }
                    />
                    <Stack.Screen name="library" />
                    <Stack.Screen name="profile" />
                    <Stack.Screen name="terms" />
                    <Stack.Screen name="privacy" />
                    <Stack.Screen name="verified" />
                    <Stack.Screen name="desktop-signin" />
                    <Stack.Screen name="connect-desktop" />
                  </Stack>
                </View>
              </ThemeProvider>
              <AgreementSheet
                visible={needsAgreement && checkedRemembered && !readingDocument}
                busy={agreementBusy}
                onAgree={() => void agree()}
                onDisagree={() => void disagree()}
                onOpenDocument={(document) => router.push(document === "terms" ? "/terms" : "/privacy")}
              />
              {/* Jarvis's own alerts and confirmations, above every screen */}
              <AppDialogHost />
              {covered ? cover : null}
            </>
          )}
        </SavedRepliesProvider>
      </GlassEffectProvider>
    </AppearancePreferencesProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  waking: { position: "absolute", top: "50%", left: 24, right: 24, marginTop: 72, textAlign: "center", fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 22 },
  titleStrip: { height: OVERLAY_TITLE_BAR },
});

/**
 * The browser's own parts (scrollbars, form controls) follow the theme you picked in Appearance, not only the system's.
 * It sits inside AppearancePreferencesProvider: outside it your choice reads as "system", so a Mac in dark mode got
 * dark scrollbars on JarvisAI's light theme.
 */
function PageColorScheme() {
  const scheme = useStableColorScheme();
  const preference = useThemePreference();
  const hydrated = useHydrated();
  useEffect(() => {
    if (typeof document === "undefined" || !hydrated) return;
    document.documentElement.style.colorScheme = scheme === "dark" ? "dark" : "light";
    // the desktop app: the window's glass follows the picked theme too (or the sidebar stays solid while they differ)
    setAppScheme(scheme === "dark" ? "dark" : "light");
  }, [scheme, hydrated]);
  useEffect(() => {
    if (hydrated) followAppTheme(preference);
  }, [preference, hydrated]);
  return null;
}
