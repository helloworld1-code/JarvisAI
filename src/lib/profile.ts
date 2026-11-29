import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { ApiError, apiFetch, apiJson, errorMessage, sessionHeaders } from '@/lib/api';
import { API_URL } from '@/lib/api-url';

/**
 * The signed-in user's profile. Photos are private on the server; the profile comes with short-lived links to show
 * them (avatarUrl, coverUrl), refreshed every time it's loaded.
 */
export type Profile = {
  fullName: string;
  /** YYYY-MM-DD */
  birthdate: string | null;
  /** ISO country code of the mobile number, e.g. "PH" */
  phoneCountry: string;
  /** the number without its country code, digits only */
  phoneNumber: string;
  address: string;
  avatarUrl: string | null;
  coverUrl: string | null;
};

export type PhotoKind = 'avatar' | 'cover';

export const EMPTY_PROFILE: Profile = {
  fullName: '',
  birthdate: null,
  phoneCountry: 'PH',
  phoneNumber: '',
  address: '',
  avatarUrl: null,
  coverUrl: null,
};

export async function fetchProfile(): Promise<Profile> {
  return { ...EMPTY_PROFILE, ...(await apiJson<Partial<Profile>>('/api/me/profile')) };
}

/** Saves your details (photos are saved separately, the moment you pick them) */
export async function saveProfile(profile: Profile) {
  await apiFetch('/api/me/profile', {
    method: 'PUT',
    json: {
      fullName: profile.fullName.trim(),
      birthdate: profile.birthdate,
      phoneCountry: /^[A-Z]{2}$/.test(profile.phoneCountry) ? profile.phoneCountry : 'PH',
      phoneNumber: profile.phoneNumber,
      address: profile.address.trim(),
    },
  });
}

/**
 * Shrinks a picked image (profile photo 512 px square, cover 1600 px wide) and uploads it; the server stores it under
 * a new name, removes the old one, and answers with a link to show it.
 */
export async function uploadProfilePhoto(kind: PhotoKind, uri: string): Promise<string | null> {
  const context = ImageManipulator.manipulate(uri);
  context.resize(kind === 'avatar' ? { width: 512, height: 512 } : { width: 1600 });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
  const bytes =
    Platform.OS === 'web'
      ? new Uint8Array(await (await fetch(saved.uri)).arrayBuffer())
      : await new File(saved.uri).bytes();

  let response: Awaited<ReturnType<typeof expoFetch>>;
  try {
    // Expo's fetch sends raw bytes reliably on phones too
    response = await expoFetch(`${API_URL}/api/me/photos/${kind}`, {
      method: 'PUT',
      credentials: Platform.OS === 'web' ? 'include' : 'omit',
      headers: { ...(await sessionHeaders()), 'Content-Type': 'image/jpeg' },
      body: bytes,
    });
  } catch {
    throw new ApiError('Jarvis could not reach its server. Check your connection and try again.', 0, null);
  }
  const body = (await response.json().catch(() => null)) as { url?: unknown } | null;
  if (!response.ok) throw new ApiError(errorMessage(body, response.status), response.status, body);
  return typeof body?.url === 'string' ? body.url : null;
}

/** Removes your profile photo or cover */
export async function removeProfilePhoto(kind: PhotoKind) {
  await apiFetch(`/api/me/photos/${kind}`, { method: 'DELETE' });
}
