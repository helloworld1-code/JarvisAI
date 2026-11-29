import AsyncStorage from '@react-native-async-storage/async-storage';

import { apiJson } from '@/lib/api';
import { authClient, currentUserId } from '@/lib/auth-client';

/**
 * Deletes your JarvisAI account for good: your chats, projects, saved replies, profile, photos and usage, on every
 * device. Then removes this device's copies and signs out here.
 */
export async function deleteAccount() {
  const userId = await currentUserId();
  const data = await apiJson<{ deleted?: boolean; error?: string }>('/api/me', { method: 'DELETE', json: { confirm: 'DELETE' } });
  if (!data?.deleted) throw new Error(typeof data?.error === 'string' ? data.error : 'Your account could not be deleted. Please try again.');

  // this device's copies of the account's chats, projects and saved replies (their keys include the user id)
  if (userId) {
    try {
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(keys.filter((key) => key.includes(userId)));
    } catch {
      // the account itself is gone; leftover local copies can't be opened without it
    }
  }
  // the account and its sessions are gone on the server; this clears this device's copy of the session
  await authClient.signOut().catch(() => undefined);
}
