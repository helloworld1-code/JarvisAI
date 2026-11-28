import AsyncStorage from '@react-native-async-storage/async-storage';

import { getFunctionErrorMessage } from '@/lib/jarvis-chat';
import { supabase } from '@/lib/supabase';

/**
 * Deletes your JarvisAI account for good (the jarvis-delete-account function): your chats, projects, saved replies,
 * profile, photos and usage, on every device. Then removes this device's copies and signs out here.
 */
export async function deleteAccount() {
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;

  const { data, error } = await supabase.functions.invoke<{ deleted?: boolean; error?: string }>('jarvis-delete-account', {
    body: { confirm: 'DELETE' },
  });
  if (error) throw new Error(await getFunctionErrorMessage(error));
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
  // the user no longer exists, so signing out only needs to clear this device's session
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
}
