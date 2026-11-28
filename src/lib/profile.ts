import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/** The signed-in user's profile (public.profiles). Photos are paths in the private profile-media bucket. */
export type Profile = {
  fullName: string;
  /** YYYY-MM-DD */
  birthdate: string | null;
  /** ISO country code of the mobile number, e.g. "PH" */
  phoneCountry: string;
  /** the number without its country code, digits only */
  phoneNumber: string;
  address: string;
  avatarPath: string | null;
  coverPath: string | null;
};

export const EMPTY_PROFILE: Profile = {
  fullName: '',
  birthdate: null,
  phoneCountry: 'PH',
  phoneNumber: '',
  address: '',
  avatarPath: null,
  coverPath: null,
};

const BUCKET = 'profile-media';
/** Signed photo links last a day; they are refreshed whenever the profile is loaded */
const LINK_SECONDS = 60 * 60 * 24;

type ProfileRow = {
  full_name: string | null;
  birthdate: string | null;
  phone_country: string | null;
  phone_number: string | null;
  address: string | null;
  avatar_url: string | null;
  cover_path: string | null;
};

async function currentUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Sign in to edit your profile.');
  return data.user.id;
}

export async function fetchProfile(): Promise<Profile> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, birthdate, phone_country, phone_number, address, avatar_url, cover_path')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  const row = data as ProfileRow | null;
  if (!row) return EMPTY_PROFILE;
  return {
    fullName: row.full_name ?? '',
    birthdate: row.birthdate,
    phoneCountry: row.phone_country ?? 'PH',
    phoneNumber: row.phone_number ?? '',
    address: row.address ?? '',
    avatarPath: row.avatar_url,
    coverPath: row.cover_path,
  };
}

export async function saveProfile(profile: Profile) {
  const userId = await currentUserId();
  const { error } = await supabase.from('profiles').upsert({
    id: userId,
    full_name: profile.fullName.trim() || null,
    birthdate: profile.birthdate,
    phone_country: profile.phoneNumber ? profile.phoneCountry : null,
    phone_number: profile.phoneNumber || null,
    address: profile.address.trim() || null,
    avatar_url: profile.avatarPath,
    cover_path: profile.coverPath,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

/** A viewable link for a stored photo (older Google avatars are already full URLs) */
export async function photoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
  if (error) return null;
  return data.signedUrl;
}

/**
 * Shrinks a picked image (profile photo 512 px square, cover 1600 px wide), uploads it to the user's own folder and
 * returns its storage path. Each upload gets a new name so phones never show a cached older photo.
 */
export async function uploadProfilePhoto(kind: 'avatar' | 'cover', uri: string): Promise<string> {
  const userId = await currentUserId();
  const context = ImageManipulator.manipulate(uri);
  context.resize(kind === 'avatar' ? { width: 512, height: 512 } : { width: 1600 });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
  const bytes =
    Platform.OS === 'web'
      ? new Uint8Array(await (await fetch(saved.uri)).arrayBuffer())
      : await new File(saved.uri).bytes();
  const path = `${userId}/${kind}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

/** Saves just one photo's path to the profile (the other details are left as they are) */
export async function saveProfilePhoto(kind: 'avatar' | 'cover', path: string | null) {
  const userId = await currentUserId();
  const { error } = await supabase
    .from('profiles')
    .upsert({ id: userId, [kind === 'avatar' ? 'avatar_url' : 'cover_path']: path, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** Removes a photo this app uploaded earlier (best effort; older Google avatar URLs are left alone) */
export async function removeProfilePhoto(path: string | null) {
  if (!path || /^https?:\/\//.test(path)) return;
  await supabase.storage.from(BUCKET).remove([path]);
}
