import { supabase } from "@/lib/supabase";

export type AuthCallbackResult = {
  user: NonNullable<Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"]>;
  isRecovery: boolean;
};

const callbackPromises = new Map<string, Promise<AuthCallbackResult>>();
const completedCallbacks = new Map<string, boolean>();

function callbackHasPayload(url: URL) {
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

export function completeAuthCallback(url: string): Promise<AuthCallbackResult> {
  if (completedCallbacks.has(url)) {
    return supabase.auth.getUser().then(({ data, error }) => {
      if (error) throw error;
      if (!data.user)
        throw new Error("The authentication session could not be restored.");
      return {
        user: data.user,
        isRecovery: completedCallbacks.get(url) ?? false,
      };
    });
  }

  const existing = callbackPromises.get(url);
  if (existing) return existing;

  const task = (async () => {
    const parsed = new URL(url);
    const query = parsed.searchParams;
    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ""));
    const errorDescription =
      query.get("error_description") ?? hash.get("error_description");
    const errorCode =
      query.get("error_code") ??
      hash.get("error_code") ??
      query.get("error") ??
      hash.get("error");
    if (errorDescription || errorCode) {
      throw new Error(
        errorDescription ?? errorCode ?? "Authentication was not completed.",
      );
    }

    const code = query.get("code") ?? hash.get("code");
    const tokenHash = query.get("token_hash") ?? hash.get("token_hash");
    const type = query.get("type") ?? hash.get("type");
    let isRecovery = type === "recovery";
    const accessToken = hash.get("access_token") ?? query.get("access_token");
    const refreshToken =
      hash.get("refresh_token") ?? query.get("refresh_token");

    const { data: currentSession, error: sessionError } =
      await supabase.auth.getSession();
    if (sessionError) throw sessionError;

    // On web, Supabase can finish the URL callback during client initialization
    // and remove its parameters before this route mounts. Reuse that session.
    const browserUrl =
      typeof window === "undefined" ? null : new URL(window.location.href);
    const callbackWasDetectedInBrowser = Boolean(
      currentSession.session &&
        browserUrl &&
        callbackHasPayload(parsed) &&
        !callbackHasPayload(browserUrl),
    );

    if (callbackWasDetectedInBrowser) {
      // Supabase already exchanged this browser callback during initialization.
    } else if (code) {
      const flowId = query.get("sb_flow_id") ?? hash.get("sb_flow_id");
      const { data, error } = await supabase.auth.exchangeCodeForSession(
        code,
        flowId ? { flowId } : undefined,
      );
      if (error) throw error;
      if ((data as { redirectType?: string }).redirectType === "recovery") {
        isRecovery = true;
      }
    } else if (tokenHash) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: isRecovery ? "recovery" : "email",
      });
      if (error) throw error;
    } else if (accessToken && refreshToken) {
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) throw error;
    } else if (!currentSession.session) {
      throw new Error(
        "The callback did not contain an authorization code or session tokens.",
      );
    }

    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!data.user)
      throw new Error("Supabase did not return an authenticated user.");

    completedCallbacks.set(url, isRecovery);
    return { user: data.user, isRecovery };
  })();

  callbackPromises.set(url, task);
  task.finally(() => callbackPromises.delete(url)).catch(() => undefined);
  return task;
}
