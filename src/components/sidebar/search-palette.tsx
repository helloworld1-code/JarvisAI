import { Code, Search } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputKeyPressEvent,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { GlassBackdrop, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { ChatBubbleIcon } from '@/components/ui/chat-bubble-icon';
import { FONT, usePipColors } from '@/theme/pip';

export type PaletteChat = { id: string; title: string; mode?: 'chat' | 'code' };

const LIST_ID = 'search-palette-list';
const optionId = (index: number) => `search-palette-option-${index}`;
// enough to find a chat by its title; the rest are a few more letters away
const MAX_RESULTS = 50;

/**
 * Wide windows: the chat search (the sidebar's Search row, or Cmd/Ctrl+K) as a centred box over the app, 640 wide. It
 * searches the same chats as the sidebar did (this side's, or the open project's) by title. ↑ and ↓ move, Enter opens
 * the highlighted chat, Escape or a click outside closes it. Open it by mounting it; it starts empty each time.
 */
export function SearchPalette({ chats, onOpen, onClose }: { chats: PaletteChat[]; onOpen: (id: string) => void; onClose: () => void }) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const reduceMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const needle = query.trim().toLowerCase();
  const matches = (needle ? chats.filter((chat) => chat.title.toLowerCase().includes(needle)) : chats).slice(0, MAX_RESULTS);
  const current = Math.min(active, Math.max(0, matches.length - 1));

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, []);

  // web: the highlighted row stays in view as ↑ and ↓ move through a long list
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.getElementById(optionId(current))?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const open = (index: number) => {
    const chat = matches[index];
    if (!chat) return;
    onClose();
    onOpen(chat.id);
  };

  const onKeyPress = (event: TextInputKeyPressEvent) => {
    const key = event.nativeEvent.key;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (!matches.length) return;
      const step = key === 'ArrowDown' ? 1 : -1;
      setActive((current + step + matches.length) % matches.length);
    } else if (key === 'Enter') {
      event.preventDefault();
      open(current);
    } else if (key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <Modal visible transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* the scrim is for the mouse; the keyboard closes with Escape */}
        <Pressable
          accessible={false}
          focusable={false}
          aria-hidden
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]}
        />
        <View
          role="dialog"
          aria-label="Search chats"
          accessibilityViewIsModal
          style={[
            styles.card,
            { width: Math.min(640, width - 48), marginTop: Math.round(height * 0.14), maxHeight: Math.round(height * 0.66) },
            { backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow },
            glassSurface(glass, c.card, dark, 'strong'),
          ]}>
          <GlassBackdrop mode={glass} dark={dark} />
          <View style={[styles.field, { borderBottomColor: c.rim }]}>
            <Search size={18} color={c.muted} strokeWidth={1.75} />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                setActive(0);
              }}
              onKeyPress={onKeyPress}
              placeholder="Search chats"
              placeholderTextColor={c.placeholder}
              accessibilityLabel="Search chats"
              returnKeyType="search"
              autoCorrect={false}
              style={[styles.input, { color: c.ink }]}
              {...(Platform.OS === 'web'
                ? ({
                    role: 'combobox',
                    'aria-expanded': true,
                    'aria-autocomplete': 'list',
                    'aria-controls': LIST_ID,
                    'aria-activedescendant': matches.length ? optionId(current) : undefined,
                  } as object)
                : null)}
            />
          </View>
          <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
            {matches.length ? (
              <View nativeID={LIST_ID} aria-label="Chats" {...({ role: 'listbox' } as object)}>
                {matches.map((chat, index) => {
                  const highlighted = index === current;
                  return (
                    <Pressable
                      key={chat.id}
                      nativeID={optionId(index)}
                      role="option"
                      aria-selected={highlighted}
                      aria-label={chat.mode === 'code' ? `${chat.title || 'New chat'}, Jarvis Code chat` : chat.title || 'New chat'}
                      // the list is worked from the search box, so its rows aren't extra Tab stops
                      focusable={false}
                      onHoverIn={() => setActive(index)}
                      onPress={() => open(index)}
                      style={({ pressed }) => [styles.row, highlighted && { backgroundColor: c.field }, pressed && styles.pressed]}>
                      {chat.mode === 'code' ? <Code size={18} color={c.muted} strokeWidth={1.75} /> : <ChatBubbleIcon color={c.muted} size={18} />}
                      <Text numberOfLines={1} style={[styles.title, { color: c.ink }]}>
                        {chat.title || 'New chat'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={[styles.empty, { color: c.muted }]}>{needle ? `No chats match “${query.trim()}”.` : 'No chats yet.'}</Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center' },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  field: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minWidth: 0, minHeight: 52, fontFamily: FONT.regular, fontSize: 15, outlineStyle: 'none' } as object,
  list: { padding: 6 },
  row: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 8, borderCurve: 'continuous' },
  title: { flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 14, lineHeight: 19 },
  empty: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, paddingHorizontal: 10, paddingVertical: 12 },
  pressed: { opacity: 0.7 },
});
