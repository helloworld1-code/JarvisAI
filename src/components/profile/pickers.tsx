import { useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { COUNTRIES, flagOf, type Country } from '@/lib/countries';
import { FONT, usePipColors } from '@/theme/pip';

function SheetHeader({ title, onClose, action }: { title: string; onClose: () => void; action?: { label: string; onPress: () => void } }) {
  const c = usePipColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: Platform.OS === 'ios' ? 14 : insets.top + 10, borderBottomColor: c.rim }]}>
      <Pressable accessibilityRole="button" hitSlop={10} onPress={onClose}>
        <Text style={[styles.headerAction, { color: c.muted }]}>Cancel</Text>
      </Pressable>
      <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
      {action ? (
        <Pressable accessibilityRole="button" hitSlop={10} onPress={action.onPress}>
          <Text style={[styles.headerAction, styles.strong, { color: c.ink }]}>{action.label}</Text>
        </Pressable>
      ) : (
        <View style={styles.headerSpacer} />
      )}
    </View>
  );
}

/** A searchable list of countries with their flags and dialling codes */
export function CountryPickerSheet({ selected, onPick, onClose }: { selected: string; onPick: (country: Country) => void; onClose: () => void }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/^\+/, '');
    if (!needle) return COUNTRIES;
    return COUNTRIES.filter(
      (country) =>
        country.name.toLowerCase().includes(needle) || country.dial.includes(needle) || country.code.toLowerCase() === needle,
    );
  }, [query]);

  return (
    <Modal visible animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: c.page }, glassSurface(glass, c.page, dark, 'strong')]}>
        <GlassBackdrop mode={glass} dark={dark} />
        <SheetHeader title="Country code" onClose={onClose} />
        <View style={styles.searchWrap}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search country or code"
            placeholderTextColor={c.placeholder}
            autoCorrect={false}
            autoFocus
            style={[styles.search, { color: c.ink, backgroundColor: c.field, borderColor: c.fieldRim }]}
            accessibilityLabel="Search countries"
          />
        </View>
        <FlatList
          data={results}
          keyExtractor={(item) => item.code}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 20 }}
          renderItem={({ item }) => {
            const active = item.code === selected;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${item.dial}`}
                accessibilityState={{ selected: active }}
                onPress={() => onPick(item)}
                style={({ pressed }) => [styles.countryRow, active && { backgroundColor: c.field }, pressed && styles.pressed]}>
                <Text style={styles.flag}>{flagOf(item.code)}</Text>
                <Text numberOfLines={1} style={[styles.countryName, { color: c.ink }]}>
                  {item.name}
                </Text>
                <Text style={[styles.dial, { color: c.muted }]}>{item.dial}</Text>
              </Pressable>
            );
          }}
          ListEmptyComponent={<Text style={[styles.empty, { color: c.muted }]}>No country matches “{query.trim()}”.</Text>}
        />
      </View>
    </Modal>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const daysIn = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

/** Pick a birthdate from three columns: month, day, year (YYYY-MM-DD out) */
export function BirthdatePickerSheet({ value, onPick, onClose }: { value: string | null; onPick: (date: string) => void; onClose: () => void }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const thisYear = new Date().getFullYear();
  const initial = value ? value.split('-').map(Number) : [2000, 1, 1];
  const [year, setYear] = useState(initial[0]);
  const [month, setMonth] = useState(initial[1] - 1);
  const [day, setDay] = useState(initial[2]);
  const maxDay = daysIn(year, month);
  const safeDay = Math.min(day, maxDay);
  const years = useMemo(() => Array.from({ length: 111 }, (_, i) => thisYear - i), [thisYear]);

  const column = <T extends number>(items: T[], selected: number, label: (item: T) => string, onSelect: (item: T) => void, flex = 1) => (
    <ScrollView style={[styles.column, { flex }]} contentContainerStyle={styles.columnContent} showsVerticalScrollIndicator={false}>
      {items.map((item) => {
        const active = item === selected;
        return (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(item)}
            style={({ pressed }) => [styles.option, active && { backgroundColor: c.ink }, pressed && !active && styles.pressed]}>
            <Text style={[styles.optionLabel, { color: active ? c.buttonText : c.ink }]}>{label(item)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const done = () => {
    onPick(`${year}-${String(month + 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`);
  };

  return (
    <Modal visible animationType="slide" presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'} onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: c.page, paddingBottom: insets.bottom + 12 }, glassSurface(glass, c.page, dark, 'strong')]}>
        <GlassBackdrop mode={glass} dark={dark} />
        <SheetHeader title="Birthdate" onClose={onClose} action={{ label: 'Done', onPress: done }} />
        <Text style={[styles.preview, { color: c.ink }]}>
          {MONTHS[month]} {safeDay}, {year}
        </Text>
        <View style={styles.columns}>
          {column(
            MONTHS.map((_, i) => i),
            month,
            (i) => MONTHS[i],
            setMonth,
            1.6,
          )}
          {column(
            Array.from({ length: maxDay }, (_, i) => i + 1),
            safeDay,
            (d) => String(d),
            setDay,
          )}
          {column(years, year, (y) => String(y), setYear, 1.2)}
        </View>
      </View>
    </Modal>
  );
}

export const formatBirthdate = (value: string | null) => {
  if (!value) return '';
  const [y, m, d] = value.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontFamily: FONT.medium, fontSize: 17, letterSpacing: -0.3 },
  headerAction: { fontFamily: FONT.regular, fontSize: 16, minWidth: 56 },
  strong: { fontFamily: FONT.medium, textAlign: 'right' },
  headerSpacer: { minWidth: 56 },
  searchWrap: { padding: 16 },
  search: { fontFamily: FONT.regular, height: 48, borderRadius: 24, borderWidth: 1, paddingHorizontal: 18, fontSize: 16 },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 12, borderRadius: 25 },
  flag: { fontSize: 22 },
  countryName: { flex: 1, fontFamily: FONT.regular, fontSize: 16 },
  dial: { fontFamily: FONT.medium, fontSize: 14, fontVariant: ['tabular-nums'] },
  empty: { fontFamily: FONT.regular, fontSize: 14, textAlign: 'center', marginTop: 30 },
  preview: { fontFamily: FONT.medium, fontSize: 26, letterSpacing: -0.6, textAlign: 'center', marginVertical: 20 },
  columns: { flex: 1, flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
  column: {},
  columnContent: { gap: 4, paddingBottom: 20 },
  option: { minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  optionLabel: { fontFamily: FONT.regular, fontSize: 16 },
  pressed: { opacity: 0.6 },
});
