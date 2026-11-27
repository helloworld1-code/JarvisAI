import * as Linking from "expo-linking";
import { Platform } from "react-native";

function isLocalHost(hostname: string) {
  const normalizedHost = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    normalizedHost === "localhost" ||
    normalizedHost === "127.0.0.1" ||
    normalizedHost === "::1" ||
    normalizedHost.endsWith(".localhost")
  );
}

export function getAuthRedirectUrl() {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") {
      throw new Error("The authentication redirect requires a browser origin.");
    }

    const configuredCallback = process.env.EXPO_PUBLIC_WEB_AUTH_CALLBACK_URL?.trim();
    if (configuredCallback) {
      const callbackUrl = new URL(configuredCallback);
      if (callbackUrl.protocol !== "https:" && !isLocalHost(callbackUrl.hostname)) {
        throw new Error("The web authentication callback must use HTTPS.");
      }
      return callbackUrl.toString();
    }

    const callbackUrl = new URL("/auth/callback", window.location.origin);
    if (isLocalHost(callbackUrl.hostname)) {
      throw new Error(
        "Jarvis is running at a local address. A reset link from localhost only opens on this computer while the Expo web server is running. Open Jarvis from a public HTTPS address, then request a new link.",
      );
    }

    return callbackUrl.toString();
  }

  return Linking.createURL("auth/callback");
}
