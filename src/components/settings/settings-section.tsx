import { Children, createContext, Fragment, isValidElement, useContext, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';

import { FONT, usePipColors } from '@/theme/pip';

/** Narrow windows (phones): a row's control goes under its label, and buttons and segments fill the width */
export function useSettingsCompact() {
  return useWindowDimensions().width < 600;
}

/**
 * The title a phone's top bar already shows for the open section ("General"): a section with the same title leaves
 * its own heading out, so the name doesn't appear twice. Its description still shows.
 */
const PageTitle = createContext<string | null>(null);
export const SettingsPageTitle = PageTitle.Provider;

/**
 * A Settings section: a title, then its rows on one card with a hairline between them. `bare` drops the card for
 * content that is its own card (the profile card).
 */
export function SettingsSection({
  title,
  description,
  children,
  bare = false,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  bare?: boolean;
}) {
  const c = usePipColors();
  // a hairline between rows (empty slots, such as a row shown only sometimes, are skipped)
  const rows = Children.toArray(children);
  const pageTitle = useContext(PageTitle);
  const shownTitle = title && title !== pageTitle ? title : null;
  return (
    <View style={styles.section}>
      {shownTitle || description ? (
        <View style={styles.heading}>
          {shownTitle ? (
            <Text role="heading" aria-level={2} style={[styles.title, { color: c.ink }]}>
              {shownTitle}
            </Text>
          ) : null}
          {description ? <Text style={[styles.description, { color: c.muted }]}>{description}</Text> : null}
        </View>
      ) : null}
      {bare ? (
        children
      ) : (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.rim }]}>
          {rows.map((row, index) => (
            <Fragment key={isValidElement(row) && row.key != null ? row.key : index}>
              {index > 0 ? <View style={[styles.divider, { backgroundColor: c.rim }]} /> : null}
              {row}
            </Fragment>
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * A row: the label and a short description on the left, the control on the right (a segmented choice, a select, a
 * switch or a short button), at least 24 apart. On a phone the control goes under the text.
 */
export function SettingsRow({
  label,
  description,
  children,
  stackOnPhone = true,
}: {
  label: string;
  description?: string;
  children?: ReactNode;
  /** false for a small control that still fits beside the text on a phone (a value, a switch) */
  stackOnPhone?: boolean;
}) {
  const c = usePipColors();
  const compact = useSettingsCompact();
  const stacked = compact && stackOnPhone && children != null;
  return (
    <View style={[styles.row, stacked && styles.rowStacked]}>
      <View style={stacked ? styles.copyStacked : styles.copy}>
        <Text style={[styles.label, { color: c.ink }]}>{label}</Text>
        {description ? <Text style={[styles.description, { color: c.muted }]}>{description}</Text> : null}
      </View>
      {children != null ? <View style={stacked ? styles.controlStacked : styles.control}>{children}</View> : null}
    </View>
  );
}

/** A block in a section that isn't a label + control row: a field with its Save button, the theme tiles, a note */
export function SettingsBlock({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.block, style]}>{children}</View>;
}

/** Plain text in a section: an explanation, or a saved / failed message */
export function SettingsNote({
  children,
  tone = 'muted',
  alert = false,
}: {
  children: ReactNode;
  tone?: 'muted' | 'error' | 'success';
  alert?: boolean;
}) {
  const c = usePipColors();
  const color = tone === 'error' ? c.error : tone === 'success' ? c.success : c.muted;
  return (
    <Text role={alert ? 'alert' : undefined} style={[styles.description, { color }]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: { gap: 4, paddingHorizontal: 2 },
  title: { fontFamily: FONT.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  card: { borderWidth: 1, borderRadius: 16, borderCurve: 'continuous', paddingHorizontal: 18, overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth },
  row: { minHeight: 64, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 24 },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  // no flex here: on the web flex 1 sets a zero basis, which squeezes the text to nothing in a column
  copyStacked: { minWidth: 0, gap: 3 },
  control: { flexShrink: 0, alignItems: 'flex-end', maxWidth: '55%' },
  controlStacked: { alignSelf: 'stretch' },
  block: { paddingVertical: 16, gap: 12 },
  label: { fontFamily: FONT.medium, fontSize: 15, lineHeight: 20 },
  description: { fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
});
