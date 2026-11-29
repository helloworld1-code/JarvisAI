import { expoClient } from '@better-auth/expo/client';
import { inferAdditionalFields } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';

import { API_URL } from '@/lib/api-url';

/**
 * Sign-in with JarvisAI's server (Better Auth). On the web the browser keeps the session in an http-only cookie that
 * page scripts can't read; on phones it is kept in the device's secure storage (Keychain / Keystore).
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  plugins: [
    expoClient({ scheme: 'jarvismobile', storagePrefix: 'jarvis', storage: SecureStore }),
    // the Terms version you agreed to, set only by the server
    inferAdditionalFields({
      user: {
        agreementVersion: { type: 'number', required: false, input: false },
        agreedAt: { type: 'date', required: false, input: false },
      },
    }),
  ],
});

export type SessionUser = NonNullable<ReturnType<typeof authClient.useSession>['data']>['user'];

/** The signed-in person's id, or null (reads the current session; on phones a saved copy works offline) */
export async function currentUserId(): Promise<string | null> {
  const { data } = await authClient.getSession();
  return data?.user.id ?? null;
}
