import { AppState, Platform } from 'react-native';

/**
 * Right away while the app is on the screen; on a phone that has left it, once you are back. For sending what was
 * dictated (iOS soon cuts off an app it can't see) and for speaking (not over whatever you are doing now).
 */
export async function whenOnScreen() {
  const now = AppState.currentState;
  if (Platform.OS === 'web' || (now !== 'background' && now !== 'inactive')) return;
  await new Promise<void>((resolve) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      subscription.remove();
      resolve();
    });
  });
}
