import { Check, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { createContext, useContext, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing, useWebTitle } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

/**
 * The rows of the message box's menus (the "+" menu, the model and mode menus): 40 points tall in a popover on a
 * computer, 52 in a bottom sheet on a phone. Each row has the web's menu role, so screen readers read them as a menu.
 */

export type MenuLayout = 'popover' | 'sheet';
const MenuLayoutContext = createContext<MenuLayout>('popover');
export const MenuLayoutProvider = MenuLayoutContext.Provider;
export const useMenuLayout = () => useContext(MenuLayoutContext);

type RowRole = 'menuitem' | 'menuitemradio' | 'menuitemcheckbox';

function MenuRowBase({
  role,
  label,
  description,
  icon: Icon,
  trailing,
  checked,
  disabled = false,
  disabledReason,
  submenu = false,
  onPress,
}: {
  role: RowRole;
  label: string;
  description?: string;
  icon?: LucideIcon;
  trailing?: ReactNode;
  checked?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  submenu?: boolean;
  onPress: () => void;
}) {
  const c = usePipColors();
  const layout = useMenuLayout();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  // a disabled row says why on hover (web) and to screen readers
  useWebTitle(ref, disabled ? disabledReason : undefined);
  const sheet = layout === 'sheet';
  return (
    <Pressable
      ref={ref}
      role={role as 'menuitem'}
      aria-label={disabled && disabledReason ? `${label}. ${disabledReason}` : description ? `${label}, ${description}` : label}
      aria-checked={role === 'menuitem' ? undefined : !!checked}
      aria-disabled={disabled || undefined}
      aria-haspopup={submenu ? 'menu' : undefined}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.row,
        { minHeight: sheet ? 52 : 40 },
        (hovered || pressed || focusVisible) && !disabled && { backgroundColor: c.field },
        disabled && styles.disabled,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      {Icon ? <Icon size={18} color={c.ink} strokeWidth={1.75} /> : null}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={[styles.label, { color: c.ink }]}>
          {label}
        </Text>
        {description || (disabled && disabledReason) ? (
          <Text numberOfLines={2} style={[styles.description, { color: c.muted }]}>
            {disabled && disabledReason ? disabledReason : description}
          </Text>
        ) : null}
      </View>
      {trailing}
      {/* the choice is marked by a check, not by colour alone */}
      {role !== 'menuitem' ? <View style={styles.check}>{checked ? <Check size={16} color={c.ink} strokeWidth={1.75} /> : null}</View> : null}
      {submenu ? <ChevronRight size={16} color={c.muted} strokeWidth={1.75} /> : null}
    </Pressable>
  );
}

/** A row that does something (Upload a file, Start voice mode), with an optional shortcut or note on the right */
export function MenuActionRow(props: {
  label: string;
  description?: string;
  icon?: LucideIcon;
  hint?: string;
  disabled?: boolean;
  disabledReason?: string;
  onPress: () => void;
}) {
  const c = usePipColors();
  const { hint, ...rest } = props;
  return (
    <MenuRowBase
      role="menuitem"
      {...rest}
      trailing={hint && Platform.OS === 'web' ? <Text style={[styles.hint, { color: c.faint }]}>{hint}</Text> : null}
    />
  );
}

/** One of a set of choices (Jarvis Code's mode, the model): the chosen one has a check */
export function MenuRadioRow(props: {
  label: string;
  description?: string;
  icon?: LucideIcon;
  checked: boolean;
  tag?: ReactNode;
  disabled?: boolean;
  disabledReason?: string;
  onPress: () => void;
}) {
  const { tag, ...rest } = props;
  return <MenuRowBase role="menuitemradio" {...rest} trailing={tag} />;
}

/** A row that opens another page of the menu (›), showing the current value on the right */
export function MenuSubmenuRow({ label, value, icon, onPress }: { label: string; value?: string; icon?: LucideIcon; onPress: () => void }) {
  const c = usePipColors();
  return (
    <MenuRowBase
      role="menuitem"
      label={label}
      icon={icon}
      submenu
      onPress={onPress}
      trailing={
        value ? (
          <Text numberOfLines={1} style={[styles.value, { color: c.muted }]}>
            {value}
          </Text>
        ) : null
      }
    />
  );
}

/** The top of a menu page that was opened from a row: ‹ Back and the page's title */
export function MenuBackRow({ title, onBack }: { title: string; onBack: () => void }) {
  const c = usePipColors();
  const layout = useMenuLayout();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  return (
    <Pressable
      role={'menuitem' as 'button'}
      aria-label={`Back from ${title}`}
      onPress={onBack}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.row,
        { minHeight: layout === 'sheet' ? 48 : 36 },
        (hovered || pressed || focusVisible) && { backgroundColor: c.field },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <ChevronLeft size={18} color={c.muted} strokeWidth={1.75} />
      <Text numberOfLines={1} style={[styles.label, styles.backTitle, { color: c.ink }]}>
        {title}
      </Text>
    </Pressable>
  );
}

/** A group of rows, with an optional small heading and a thin line above it (not above the first section) */
export function MenuSection({ title, first = false, children }: { title?: string; first?: boolean; children: ReactNode }) {
  const c = usePipColors();
  return (
    <View role="group" aria-label={title} style={styles.section}>
      {first ? null : <View style={[styles.divider, { backgroundColor: c.rim }]} />}
      {title ? (
        <Text role="heading" style={[styles.sectionTitle, { color: c.muted }]}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** A short line of help under a section ("Shift+Tab to cycle") */
export function MenuNote({ children }: { children: ReactNode }) {
  const c = usePipColors();
  return <Text style={[styles.note, { color: c.muted }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderCurve: 'continuous' },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  label: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 19 },
  backTitle: { fontFamily: FONT.medium, flex: 1 },
  description: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16 },
  hint: { fontFamily: FONT.regular, fontSize: 12 },
  value: { fontFamily: FONT.regular, fontSize: 13, maxWidth: 130 },
  check: { width: 16, height: 16 },
  disabled: { opacity: 0.45 },
  section: { gap: 0 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 6, marginVertical: 4 },
  sectionTitle: { fontFamily: FONT.medium, fontSize: 12, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4 },
  note: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 16, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 6 },
});
