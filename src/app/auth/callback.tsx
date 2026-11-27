import {
  AuthLink,
  AuthMessage,
  AuthShell,
} from "@/components/auth/auth-ui";
import { completeAuthCallback } from "@/lib/auth-callback";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, View } from "react-native";

export default function AuthCallbackScreen() {
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const finishSignIn = async (url: string) => {
      try {
        const { isRecovery } = await completeAuthCallback(url);
        if (!active) return;
        router.replace(isRecovery ? "/reset-password" : "/");
      } catch (cause) {
        if (!active) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to finish signing in.",
        );
      }
    };

    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        void finishSignIn(window.location.href);
      }
    } else {
      void Linking.getInitialURL().then((url) => {
        if (!active) return;
        if (url) void finishSignIn(url);
        else setError("No authentication response was found in this link.");
      });
      const subscription = Linking.addEventListener("url", ({ url }) => {
        void finishSignIn(url);
      });
      return () => {
        active = false;
        subscription.remove();
      };
    }

    return () => {
      active = false;
    };
  }, []);

  return (
    <AuthShell
      title={error ? "Sign-in incomplete" : "Finishing sign-in"}
      subtitle={
        error
          ? "Jarvis could not complete the authentication callback."
          : "Please wait while Jarvis verifies your account."
      }
    >
      {error ? (
        <>
          <AuthMessage error>{error}</AuthMessage>
          <AuthLink onPress={() => router.replace("/login")}>
            Back to sign in
          </AuthLink>
        </>
      ) : (
        <View style={{ alignItems: "center", gap: 12 }}>
          <ActivityIndicator color="#5278F5" />
          <AuthMessage>Completing authentication…</AuthMessage>
        </View>
      )}
    </AuthShell>
  );
}
