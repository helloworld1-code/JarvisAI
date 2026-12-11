import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import Head from 'expo-router/head';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, glassPressed, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { DotGrid } from '@/components/dot-grid';
import { appAlert } from '@/components/app-dialog';
import { BirthdatePickerSheet, CountryPickerSheet, formatBirthdate } from '@/components/profile/pickers';
import { useKeyboardReveal } from '@/hooks/use-keyboard-reveal';
import { countryByCode, flagOf } from '@/lib/countries';
import {
  EMPTY_PROFILE,
  fetchProfile,
  saveProfile,
  uploadProfilePhoto,
  type Profile,
} from '@/lib/profile';
import { FONT, usePipColors } from '@/theme/pip';
import { LoadingDots } from '@/components/loading/loading-dots';

type PhotoKind = 'avatar' | 'cover';

/** Edit your profile: cover and profile photos, name, birthdate, mobile number (with country code) and address */
export default function ProfileScreen() {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [urls, setUrls] = useState<{ avatar: string | null; cover: string | null }>({ avatar: null, cover: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<PhotoKind | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [picker, setPicker] = useState<'country' | 'birthdate' | null>(null);
  const { scrollRef, contentRef, reveal } = useKeyboardReveal(90);
  const nameRef = useRef<ComponentRef<typeof View>>(null);
  const phoneRef = useRef<ComponentRef<typeof View>>(null);
  const addressRef = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const loaded = await fetchProfile();
        const avatar = loaded.avatarUrl;
        const cover = loaded.coverUrl;
        if (!active) return;
        setProfile(loaded);
        setUrls({ avatar, cover });
      } catch (error) {
        if (active) setMessage({ text: error instanceof Error ? error.message : 'Could not load your profile.', error: true });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const update = (patch: Partial<Profile>) => {
    setMessage(null);
    setProfile((current) => ({ ...current, ...patch }));
  };

  const changePhoto = async (kind: PhotoKind) => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      appAlert('Photos access needed', 'Allow Jarvis to use your photos to set a profile picture or cover.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: kind === 'avatar' ? [1, 1] : [3, 1],
      quality: 1,
    });
    if (picked.canceled || !picked.assets[0]) return;
    setUploading(kind);
    setMessage(null);
    try {
      // the server stores the new photo, removes the old one, and sends a link to show it
      const url = await uploadProfilePhoto(kind, picked.assets[0].uri);
      setProfile((current) => ({ ...current, [kind === 'avatar' ? 'avatarUrl' : 'coverUrl']: url }));
      setUrls((current) => ({ ...current, [kind]: url }));
      setMessage({ text: kind === 'avatar' ? 'Profile photo saved.' : 'Cover photo saved.' });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Could not upload that photo.', error: true });
    } finally {
      setUploading(null);
    }
  };

  const save = async () => {
    if (saving) return;
    // drop a leading 0 (e.g. 0917… in the Philippines): the country code replaces it
    const number = profile.phoneNumber.replace(/\D/g, '').replace(/^0+/, '');
    if (number && (number.length < 4 || number.length > 15)) {
      setMessage({ text: 'Enter a mobile number of 4 to 15 digits, without the country code.', error: true });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const next = { ...profile, phoneNumber: number };
      await saveProfile(next);
      setProfile(next);
      setMessage({ text: 'Profile saved to your account.' });
      setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/settings')), 700);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Could not save your profile.', error: true });
    } finally {
      setSaving(false);
    }
  };

  const country = countryByCode(profile.phoneCountry);
  const initial = (profile.fullName.trim()[0] ?? 'J').toUpperCase();
  const pill = [styles.pill, { backgroundColor: c.field, borderColor: c.fieldRim }];
  const label = [styles.label, { color: c.muted }];

  return (
    <View style={[styles.screen, { backgroundColor: c.page, experimental_backgroundImage: c.glow }]}>
      <DotGrid />
      <Head>
        <title>Edit profile · JarvisAI</title>
      </Head>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
          style={({ pressed }) => [styles.round, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark), pressed && (glass === 'none' ? styles.pressed : glassPressed)]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <Text style={[styles.backIcon, { color: c.ink }]}>‹</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[styles.headerTitle, { color: c.ink }]}>
          Edit profile
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save profile"
          disabled={saving || loading}
          onPress={() => void save()}
          style={({ pressed }) => [styles.saveButton, { backgroundColor: c.button }, (pressed || saving) && styles.pressed]}>
          {saving ? <LoadingDots color={c.buttonText} /> : <Text style={[styles.saveLabel, { color: c.buttonText }]}>Save</Text>}
        </Pressable>
      </View>

      {loading ? (
        <View style={styles.loading}>
          <LoadingDots color={c.ink} />
        </View>
      ) : (
        <KeyboardAvoidingView style={styles.screen} behavior="padding">
          <ScrollView
            ref={scrollRef}
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 20) + 30 }]}
            keyboardShouldPersistTaps="handled">
            <View ref={contentRef} collapsable={false} style={styles.content}>
              {/* cover, with the profile photo overlapping its lower edge */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={urls.cover ? 'Change cover photo' : 'Add cover photo'}
                onPress={() => void changePhoto('cover')}
                style={({ pressed }) => [styles.cover, { backgroundColor: c.field, borderColor: c.rim }, pressed && styles.pressed]}>
                {urls.cover ? <Image source={{ uri: urls.cover }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
                {uploading === 'cover' ? (
                  <LoadingDots color={urls.cover ? '#FFFFFF' : c.ink} />
                ) : !urls.cover ? (
                  <Text style={[styles.coverHint, { color: c.muted }]}>Add a cover photo</Text>
                ) : null}
                <View style={[styles.chip, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark)]}>
                  <GlassBackdrop mode={glass} dark={dark} />
                  <Text style={[styles.chipLabel, { color: c.ink }]}>{urls.cover ? 'Change cover' : 'Add cover'}</Text>
                </View>
              </Pressable>
              <View style={styles.avatarRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={urls.avatar ? 'Change profile photo' : 'Add profile photo'}
                  onPress={() => void changePhoto('avatar')}
                  style={({ pressed }) => [styles.avatar, { backgroundColor: c.ink, borderColor: c.page }, pressed && styles.pressed]}>
                  {urls.avatar ? (
                    <Image source={{ uri: urls.avatar }} contentFit="cover" style={StyleSheet.absoluteFill} />
                  ) : (
                    <Text style={[styles.avatarInitial, { color: c.buttonText }]}>{initial}</Text>
                  )}
                  {uploading === 'avatar' ? (
                    <View style={styles.avatarBusy}>
                      <LoadingDots color="#FFFFFF" />
                    </View>
                  ) : null}
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => void changePhoto('avatar')} hitSlop={8}>
                  <Text style={[styles.link, { color: c.ink }]}>{urls.avatar ? 'Change photo' : 'Add photo'}</Text>
                </Pressable>
              </View>

              <View style={[styles.card, { backgroundColor: c.card, borderColor: c.rim }, glassSurface(glass, c.card, dark, 'strong')]}>
                <GlassBackdrop mode={glass} dark={dark} />
                <View ref={nameRef} collapsable={false} style={styles.field}>
                  <Text style={label}>Full name</Text>
                  <TextInput
                    value={profile.fullName}
                    onChangeText={(fullName) => update({ fullName })}
                    placeholder="Your name"
                    placeholderTextColor={c.placeholder}
                    autoComplete="name"
                    textContentType="name"
                    maxLength={100}
                    onFocus={() => reveal(nameRef.current)}
                    style={[...pill, styles.input, { color: c.ink }]}
                  />
                </View>

                <View style={styles.field}>
                  <Text style={label}>Birthdate</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={profile.birthdate ? `Birthdate, ${formatBirthdate(profile.birthdate)}` : 'Choose your birthdate'}
                    onPress={() => setPicker('birthdate')}
                    style={({ pressed }) => [...pill, styles.pillRow, pressed && styles.pressed]}>
                    <Text style={[styles.value, { color: profile.birthdate ? c.ink : c.placeholder }]}>
                      {profile.birthdate ? formatBirthdate(profile.birthdate) : 'Choose a date'}
                    </Text>
                    <Text style={[styles.chevron, { color: c.muted }]}>›</Text>
                  </Pressable>
                </View>

                <View ref={phoneRef} collapsable={false} style={styles.field}>
                  <Text style={label}>Mobile number</Text>
                  <View style={styles.phoneRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Country code ${country.name} ${country.dial}. Change`}
                      onPress={() => setPicker('country')}
                      style={({ pressed }) => [...pill, styles.countryButton, pressed && styles.pressed]}>
                      <Text style={styles.flag}>{flagOf(country.code)}</Text>
                      <Text style={[styles.dial, { color: c.ink }]}>{country.dial}</Text>
                      <Text style={[styles.chevronSmall, { color: c.muted }]}>⌄</Text>
                    </Pressable>
                    <TextInput
                      value={profile.phoneNumber}
                      onChangeText={(text) => update({ phoneNumber: text.replace(/[^\d\s]/g, '') })}
                      placeholder={country.code === 'PH' ? '917 123 4567' : 'Number'}
                      placeholderTextColor={c.placeholder}
                      keyboardType="phone-pad"
                      autoComplete="tel-national"
                      textContentType="telephoneNumber"
                      maxLength={18}
                      onFocus={() => reveal(phoneRef.current)}
                      style={[...pill, styles.input, styles.phoneInput, { color: c.ink }]}
                      accessibilityLabel="Mobile number without the country code"
                    />
                  </View>
                </View>

                <View ref={addressRef} collapsable={false} style={styles.field}>
                  <Text style={label}>Address</Text>
                  <TextInput
                    value={profile.address}
                    onChangeText={(address) => update({ address })}
                    placeholder="Street, city, province, postal code"
                    placeholderTextColor={c.placeholder}
                    autoComplete="street-address"
                    textContentType="fullStreetAddress"
                    multiline
                    maxLength={300}
                    onFocus={() => reveal(addressRef.current)}
                    textAlignVertical="top"
                    style={[...pill, styles.input, styles.address, { color: c.ink }]}
                  />
                </View>
              </View>

              {message ? (
                <Text accessibilityLiveRegion="polite" style={[styles.message, { color: message.error ? c.error : c.success }]}>
                  {message.text}
                </Text>
              ) : null}
              <Text style={[styles.note, { color: c.faint }]}>
                Saved to your Jarvis account and private to you. Photos are stored in your own private folder.
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      {picker === 'country' ? (
        <CountryPickerSheet
          selected={profile.phoneCountry}
          onPick={(picked) => {
            update({ phoneCountry: picked.code });
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      ) : null}
      {picker === 'birthdate' ? (
        <BirthdatePickerSheet
          value={profile.birthdate}
          onPick={(birthdate) => {
            update({ birthdate });
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { minHeight: 58, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontSize: 30, lineHeight: 32, marginTop: -3 },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  saveButton: { minWidth: 72, height: 40, borderRadius: 20, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  saveLabel: { fontFamily: FONT.medium, fontSize: 15 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 4 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  cover: { height: 150, borderRadius: 26, borderWidth: 1, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  coverHint: { fontFamily: FONT.medium, fontSize: 14 },
  chip: { position: 'absolute', right: 12, bottom: 12, height: 32, borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, justifyContent: 'center' },
  chipLabel: { fontFamily: FONT.medium, fontSize: 13 },
  avatarRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, marginTop: -44, marginLeft: 18, marginBottom: 18 },
  avatar: { width: 96, height: 96, borderRadius: 48, borderWidth: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: FONT.medium, fontSize: 36 },
  avatarBusy: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  link: { fontFamily: FONT.medium, fontSize: 14, marginBottom: 10 },
  card: { borderWidth: 1, borderRadius: 28, borderCurve: 'continuous', padding: 20, gap: 16 },
  field: { gap: 6 },
  label: { fontFamily: FONT.medium, fontSize: 12.5, marginLeft: 4 },
  pill: { minHeight: 54, borderRadius: 27, borderWidth: 1, paddingHorizontal: 18 },
  pillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  input: { fontFamily: FONT.regular, fontSize: 16, ...(Platform.OS === 'web' ? { outlineWidth: 0, outlineColor: 'transparent' } : {}) },
  value: { fontFamily: FONT.regular, fontSize: 16 },
  chevron: { fontSize: 22 },
  chevronSmall: { fontSize: 14, marginTop: -4 },
  phoneRow: { flexDirection: 'row', gap: 8 },
  countryButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  flag: { fontSize: 20 },
  dial: { fontFamily: FONT.medium, fontSize: 15 },
  phoneInput: { flex: 1 },
  address: { minHeight: 96, paddingTop: 16, paddingBottom: 14, borderRadius: 24 },
  message: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19, marginTop: 14, marginLeft: 4 },
  note: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, marginTop: 12, marginLeft: 4 },
  pressed: { opacity: 0.7 },
});
