import { supabase } from '@/lib/supabase';

export type AuthCallbackResult = {
  user: NonNullable<Awaited<ReturnType<typeof supabase.auth.getUser>>['data']['user']>;
  isRecovery: boolean;
};

const callbackPromises = new Map<string, Promise<AuthCallbackResult>>();
const completedCallbacks = new Set<string>();

export function completeAuthCallback(url: string): Promise<AuthCallbackResult> {
  if (completedCallbacks.has(url)) {
    return supabase.auth.getUser().then(({ data, error }) => {
      if (error) throw error;
      if (!data.user) throw new Error('The authentication session could not be restored.');
      const parsed = new URL(url);
      return { user: data.user, isRecovery: parsed.searchParams.get('type') === 'recovery' };
    });
  }

  const existing = callbackPromises.get(url);
  if (existing) return existing;

  const task = (async () => {
    const parsed = new URL(url);
    const query = parsed.searchParams;
    const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    const errorDescription = query.get('error_description') ?? hash.get('error_description');
    const errorCode = query.get('error') ?? hash.get('error');
    if (errorDescription || errorCode) {
      throw new Error(errorDescription ?? errorCode ?? 'Authentication was not completed.');
    }

    const code = query.get('code') ?? hash.get('code');
    const tokenHash = query.get('token_hash') ?? hash.get('token_hash');
    const type = query.get('type') ?? hash.get('type');
    const isRecovery = type === 'recovery';

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) throw error;
      }
    } else if (tokenHash) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: isRecovery ? 'recovery' : 'email',
      });
      if (error) throw error;
    } else {
      const accessToken = hash.get('access_token') ?? query.get('access_token');
      const refreshToken = hash.get('refresh_token') ?? query.get('refresh_token');
      if (!accessToken || !refreshToken) {
        throw new Error('The callback did not contain an authorization code or session tokens.');
      }
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });
      if (error) throw error;
    }

    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error('Supabase did not return an authenticated user.');

    completedCallbacks.add(url);
    return { user: data.user, isRecovery };
  })();

  callbackPromises.set(url, task);
  task.finally(() => callbackPromises.delete(url)).catch(() => undefined);
  return task;
}

export function requiresGooglePasswordSetup(user: { identities?: Array<{ provider: string }> | null } | null) {
  const providers = user?.identities?.map((identity) => identity.provider) ?? [];
  return providers.includes('google') && !providers.includes('email');
}
