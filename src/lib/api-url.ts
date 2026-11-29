import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where JarvisAI's server is: EXPO_PUBLIC_API_URL (http://localhost:4000 while developing). On a phone during
 * development "localhost" would mean the phone itself, so it is swapped for the address of the computer running Expo,
 * the same one the app's code is loaded from.
 */
function resolveApiUrl() {
  const configured = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
  if (Platform.OS === 'web' || !__DEV__) return configured;
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (!devHost) return configured;
  return configured.replace(/\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/, `//${devHost}`);
}

export const API_URL = resolveApiUrl();
