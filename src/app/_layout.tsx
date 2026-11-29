import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, View } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Geist_400Regular, Geist_400Regular_Italic, Geist_500Medium, Geist_600SemiBold } from "@expo-google-fonts/geist";
import { GeistMono_400Regular, GeistMono_500Medium } from "@expo-google-fonts/geist-mono";
import { PALETTE } from "@/theme/pip";
import { AppDialogHost } from "@/components/app-dialog";
import { useStableColorScheme } from "@/components/auth/auth-ui";
import { AppearancePreferencesProvider } from "@/context/appearance-preferences";
import { GlassEffectProvider } from "@/context/glass-effect";
import { SavedRepliesProvider } from "@/context/saved-replies";
import { completeAuthCallback } from "@/lib/auth-callback";
import { supabase } from "@/lib/supabase";
import { devWarn } from "@/lib/dev-log";

type AuthDestination = "/" | "/reset-password";
type PendingAuthRoute = { destination: AuthDestination };

function hasAuthPayload(url: URL) {
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const parameters = [
    "access_token",
    "refresh_token",
    "code",
    "token_hash",
    "error",
    "error_code",
    "error_description",
  ];
  return parameters.some((parameter) =>
    url.searchParams.has(parameter) || hash.has(parameter),
  );
}

async function getAuthDestination(url: string): Promise<AuthDestination | null> {
  const parsed = new URL(url);
  if (!hasAuthPayload(parsed)) return null;

  const { isRecovery } = await completeAuthCallback(url);
  return isRecovery ? "/reset-password" : "/";
}

export default function RootLayout() {
  const scheme = useStableColorScheme();
  const segments = useSegments();
  const [sessionReady, setSessionReady] = useState(false);
  // the sign-in screens' type (Geist); if a font fails, the app still opens with the system font
  const [fontsLoaded, fontError] = useFonts({
    Geist_400Regular,
    Geist_400Regular_Italic,
    Geist_500Medium,
    Geist_600SemiBold,
    GeistMono_400Regular,
    GeistMono_500Medium,
  });
  const fontsReady = fontsLoaded || Boolean(fontError);
  const [signedIn, setSignedIn] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [pendingRoute, setPendingRoute] =
    useState<PendingAuthRoute | null>(null);

  useEffect(() => {
    let alive = true;
    const enqueueRoute = (destination: AuthDestination) => {
      setPendingRoute({ destination });
    };

    const processAuthUrl = async (url: string) => {
      try {
        const destination = await getAuthDestination(url);
        if (alive && destination) {
          if (destination === "/reset-password") setRecoveryMode(true);
          enqueueRoute(destination);
        }
      } catch (error) {
        devWarn("Unable to complete Supabase auth deep link:", error);
      }
    };

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSignedIn(Boolean(session));
        if (event === "PASSWORD_RECOVERY") {
          setRecoveryMode(true);
          enqueueRoute("/reset-password");
        } else if (event === "SIGNED_OUT") {
          setRecoveryMode(false);
          setPendingRoute(null);
        }
      },
    );

    const initialize = async () => {
      try {
        const initialUrl =
          Platform.OS === "web"
            ? typeof window === "undefined"
              ? null
              : window.location.href
            : await Linking.getInitialURL();
        if (initialUrl) await processAuthUrl(initialUrl);

        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!alive) return;
        setSignedIn(Boolean(data.session));
      } catch (error) {
        devWarn("Unable to restore the Supabase session:", error);
      } finally {
        if (alive) setSessionReady(true);
      }
    };
    void initialize();

    const linkSubscription = Linking.addEventListener("url", ({ url }) => {
      void processAuthUrl(url);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
      linkSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!sessionReady || !pendingRoute) return;
    router.replace(pendingRoute.destination);
  }, [sessionReady, pendingRoute]);

  useEffect(() => {
    const route = String(segments[0] ?? "");
    const isCallbackRoute =
      route === "auth" && String(segments[1] ?? "") === "callback";
    if (
      !sessionReady ||
      recoveryMode ||
      (pendingRoute !== null && isCallbackRoute)
    )
      return;
    const authRoutes = [
      "login",
      "register",
      "forgot-password",
      "reset-password",
      "auth",
    ];
    const inAuthRoute = authRoutes.includes(route);
    // the Terms of Use and Privacy Policy are open to everyone, signed in or not
    if (route === "terms" || route === "privacy") return;

    if (!signedIn && !inAuthRoute) {
      router.replace("/login");
      return;
    }
    if (signedIn && inAuthRoute && !isCallbackRoute) {
      router.replace("/");
    }
  }, [
    sessionReady,
    signedIn,
    recoveryMode,
    pendingRoute,
    segments,
  ]);

  return (
    <AppearancePreferencesProvider>
      <GlassEffectProvider>
        <SavedRepliesProvider>
        {!sessionReady || !fontsReady ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: PALETTE[scheme === "dark" ? "dark" : "light"].page,
          }}
        >
          <ActivityIndicator color={PALETTE[scheme === "dark" ? "dark" : "light"].ink} />
        </View>
      ) : (
        <>
          <StatusBar style={scheme === "dark" ? "light" : "dark"} />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: {
                backgroundColor: PALETTE[scheme === "dark" ? "dark" : "light"].page,
              },
              animation: "fade",
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="login" />
            <Stack.Screen name="register" />
            <Stack.Screen name="forgot-password" />
            <Stack.Screen name="reset-password" />
            <Stack.Screen name="settings" />
            <Stack.Screen name="library" />
            <Stack.Screen name="profile" />
            <Stack.Screen name="auth/callback" />
            <Stack.Screen name="terms" />
            <Stack.Screen name="privacy" />
          </Stack>
          {/* Jarvis's own alerts and confirmations, above every screen */}
          <AppDialogHost />
        </>
        )}
        </SavedRepliesProvider>
      </GlassEffectProvider>
    </AppearancePreferencesProvider>
  );
}
