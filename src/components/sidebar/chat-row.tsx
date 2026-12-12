import { Code, Ellipsis } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

import { useCanHover, useRowHeight } from './sidebar-metrics';

type Props = {
  title: string;
  /** a Jarvis Code chat: a small </> at the right end */
  code?: boolean;
  /** the chat on screen */
  active?: boolean;
  /** its ⋯ menu is open (the ⋯ stays shown) */
  menuOpen?: boolean;
  onOpen: () => void;
  onMenu: () => void;
};

/**
 * A chat in the sidebar's list: its title only, on one line. With a mouse, the ⋯ menu button replaces the </> marker on
 * hover or keyboard focus; on touch screens a long press opens the same menu (and the open chat shows its ⋯).
 */
export function ChatRow({ title, code = false, active = false, menuOpen = false, onOpen, onMenu }: Props) {
  const c = usePipColors();
  const height = useRowHeight();
  const canHover = useCanHover();
  const [hovered, setHovered] = useState(false);
  const [moreFocused, setMoreFocused] = useState(false);
  const main = useFocusRing();
  const more = useFocusRing();
  const showMore = hovered || menuOpen || main.focusVisible || moreFocused || (!canHover && active);

  return (
    <View
      role="listitem"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={[
        styles.row,
        { minHeight: height },
        hovered && { backgroundColor: c.rim },
        (active || menuOpen) && { backgroundColor: c.field },
        main.focusVisible && focusRingStyle(c.ink),
      ]}>
      <Pressable
        role="button"
        aria-label={code ? `${title}, Jarvis Code chat` : title}
        aria-selected={active}
        accessibilityHint={canHover ? undefined : 'Press and hold for more actions'}
        onPress={onOpen}
        onLongPress={onMenu}
        onFocus={main.onFocus}
        onBlur={main.onBlur}
        style={({ pressed }) => [styles.main, { minHeight: height }, pressed && styles.pressed]}>
        <Text numberOfLines={1} style={[styles.title, { color: c.ink, fontFamily: active ? FONT.medium : FONT.regular }]}>
          {title || 'New chat'}
        </Text>
      </Pressable>
      <View style={styles.trailing}>
        {code && !showMore ? <Code size={14} color={c.muted} strokeWidth={1.75} accessible={false} /> : null}
        <Pressable
          role="button"
          aria-label={`More actions for ${title || 'New chat'}`}
          aria-expanded={menuOpen}
          onPress={onMenu}
          onFocus={(event) => {
            more.onFocus(event);
            setMoreFocused(true);
          }}
          onBlur={() => {
            more.onBlur();
            setMoreFocused(false);
          }}
          hitSlop={canHover ? 6 : 10}
          // hidden, it still takes keyboard focus but not taps (a tap there opens the chat)
          pointerEvents={showMore ? 'auto' : 'none'}
          style={({ pressed }) => [
            styles.more,
            !showMore && styles.hidden,
            pressed && { backgroundColor: c.rim },
            more.focusVisible && focusRingStyle(c.ink),
          ]}>
          <Ellipsis size={16} color={c.ink} strokeWidth={1.75} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { width: '100%', flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderCurve: 'continuous' },
  main: { flex: 1, minWidth: 0, justifyContent: 'center', paddingLeft: 10, paddingRight: 4 },
  title: { fontSize: 14, lineHeight: 19 },
  // the </> and the ⋯ share one 24-point spot at the right end
  trailing: { width: 24, height: 24, marginRight: 6, alignItems: 'center', justifyContent: 'center' },
  more: { position: 'absolute', top: 0, left: 0, width: 24, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  pressed: { opacity: 0.7 },
});
