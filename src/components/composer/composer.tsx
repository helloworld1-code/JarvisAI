import { AudioLines, Mic, Square } from 'lucide-react-native';
import { useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, View, type TextInput, type TextInputKeyPressEvent } from 'react-native';

import { GlassBackdrop, GlassGroup, glassSurface, useGlassMode, useIsDark } from '@/components/glass';
import { IconButton } from '@/components/ui/icon-button';
import type { CodeMode } from '@/lib/code/task';
import type { ChatAttachment } from '@/lib/jarvis-chat';
import { usePipColors } from '@/theme/pip';

import { AttachmentTray } from './attachment-tray';
import { ComposerTextarea } from './composer-textarea';
import { COMMAND_LIST_ID } from './command-menu';
import { ComposerPopover } from './composer-popover';
import { ModeChip, ModeMenuList } from './mode-menu';
import { ModelChip, ModelMenuList } from './model-menu';
import { PlusButton, PlusMenu, type PlusMenuActions } from './plus-menu';
import { SendStopButton } from './send-stop-button';
import { slashQuery } from './slash-trigger';

export type ComposerProps = {
  /** the empty chat on the home screen: two lines tall to start with (`homeLines` in a wide window) */
  home: boolean;
  homeLines?: 2 | 3;
  /** under 768 points: the phone layout (a one-row pill while empty, bottom sheets for menus) */
  narrow: boolean;
  maxWidth?: number;
  message: string;
  onChangeMessage: (text: string) => void;
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  onFocusChange?: (focused: boolean) => void;
  placeholder: string;
  attachments: ChatAttachment[];
  onRemoveAttachment: (index: number) => void;
  preparingAttachment: boolean;
  /** while dictating: what shows in place of the text field (the listening wave) */
  recordingView: ReactNode | null;
  transcribing: boolean;
  online: boolean;
  /** Jarvis is replying: Send becomes Stop */
  sending: boolean;
  /** a Jarvis Code change waits for Allow or Deny: the box is dimmed until it's answered */
  awaitingApproval: boolean;
  /** Settings → General: Enter sends, or Cmd/Ctrl+Enter sends */
  sendWith: 'enter' | 'modEnter';
  onSend: () => void;
  onStop: () => void;
  onToggleDictation: () => void;
  onVoiceMode: () => void;
  /** Jarvis Code with a folder open: its mode in the toolbar (in place of the model), and Shift+Tab to cycle it */
  code?: { mode: CodeMode; onMode: (mode: CodeMode) => void; onCycle: () => void };
  plus: PlusMenuActions;
  /** under the box: the project and folder choices */
  footer?: ReactNode;
  /** wide windows: the same choices as pills in the toolbar, right after [+] */
  tools?: ReactNode;
  /**
   * The "/" command menu's hook: while the message is "/" plus a command's name, this is asked for what to show in a
   * popover above the text field (return null for nothing). `close` hides it until the text changes.
   */
  renderSlashMenu?: (query: string, close: () => void) => ReactNode;
  /** keys typed while that popover shows (↑, ↓, Enter, Tab): return true when the menu used the key */
  onSlashKey?: (key: string) => boolean;
  /** the id of the menu's highlighted row (web: aria-activedescendant on the text field) */
  slashActiveId?: string;
  /** a command waiting for its text ("/rename ✕"), shown at the start of the text field */
  commandChip?: ReactNode;
  /** Backspace in an empty box while a command chip shows: takes the chip away */
  onRemoveChip?: () => void;
  /** a picker opened by a "/" command: the model list, or Jarvis Code's modes */
  picker?: 'model' | 'mode' | null;
  onClosePicker?: () => void;
  /** phones: the model ("Auto ⌄") is in the chat's top bar, so the box leaves its own model chip out */
  modelInHeader?: boolean;
};

/**
 * The message box: one rounded card holding what's attached, the text field and a toolbar ([+] and, in wide windows,
 * the project and folder pills on the left; the model or mode, the microphone, voice mode while empty and Send/Stop on the right). Its edge darkens and its shadow
 * deepens while you type in it. On a phone an empty box is a single pill row that opens into the card as you type.
 */
export function Composer({
  home,
  homeLines = 2,
  narrow,
  maxWidth,
  message,
  onChangeMessage,
  inputRef,
  onFocusChange,
  placeholder,
  attachments,
  onRemoveAttachment,
  preparingAttachment,
  recordingView,
  transcribing,
  online,
  sending,
  awaitingApproval,
  sendWith,
  onSend,
  onStop,
  onToggleDictation,
  onVoiceMode,
  code,
  plus,
  footer,
  tools,
  renderSlashMenu,
  onSlashKey,
  slashActiveId,
  commandChip,
  onRemoveChip,
  picker = null,
  onClosePicker,
  modelInHeader = false,
}: ComposerProps) {
  const c = usePipColors();
  const glass = useGlassMode();
  const dark = useIsDark();
  const anchorRef = useRef<ComponentRef<typeof View>>(null);
  const plusRef = useRef<ComponentRef<typeof View>>(null);
  const [focused, setFocused] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  // the text the "/" popover was closed for (Escape): it stays closed until you type something else
  const [slashClosedFor, setSlashClosedFor] = useState<string | null>(null);

  const recording = recordingView !== null;
  const hasContent = message.trim().length > 0 || attachments.length > 0;
  const canSend = hasContent && online && !recording && !transcribing && !awaitingApproval;
  // a command chip keeps the full card, so the chip has room beside the text
  const compact = narrow && !hasContent && !sending && !commandChip;
  const buttonSize = narrow ? 40 : 32;

  const query = renderSlashMenu && slashClosedFor !== message ? slashQuery(message) : null;
  const slashMenu = query !== null && renderSlashMenu ? renderSlashMenu(query, () => setSlashClosedFor(message)) : null;

  const onKeyPress = (event: TextInputKeyPressEvent) => {
    // Backspace in an empty box takes away a waiting command's chip (web and phones)
    if (event.nativeEvent.key === 'Backspace' && !message && commandChip && onRemoveChip) {
      onRemoveChip();
      return;
    }
    if (Platform.OS !== 'web') return;
    const key = event.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & {
      shiftKey?: boolean;
      metaKey?: boolean;
      ctrlKey?: boolean;
      isComposing?: boolean;
      keyCode?: number;
    };
    // a key that finishes typing with an input method (Japanese, Chinese…) belongs to it, not to the box
    if (key.isComposing || key.keyCode === 229) return;
    if (slashMenu) {
      if (key.key === 'Escape') {
        event.preventDefault();
        setSlashClosedFor(message);
        return;
      }
      if (onSlashKey?.(key.key)) {
        event.preventDefault();
        return;
      }
    }
    // Shift+Tab cycles Jarvis Code's mode (Manual → Accept edits → Auto → Plan) while a folder is open
    if (key.key === 'Tab' && key.shiftKey && code) {
      event.preventDefault();
      code.onCycle();
      return;
    }
    // Enter sends (Shift+Enter: a new line), or, if chosen in Settings, Cmd/Ctrl+Enter sends
    const withModifier = key.metaKey || key.ctrlKey;
    if (key.key === 'Enter' && !key.shiftKey && (sendWith === 'enter' || withModifier)) {
      event.preventDefault();
      if (canSend && !sending) onSend();
    }
  };

  const plusButton = (
    <PlusButton
      buttonRef={plusRef}
      expanded={plusOpen}
      loading={preparingAttachment}
      size={buttonSize}
      onPress={() => {
        if (!plusOpen) setPlusOpen(true);
      }}
    />
  );
  const chip = code ? (
    <ModeChip mode={code.mode} onMode={code.onMode} anchorRef={anchorRef} sheet={narrow} />
  ) : plus.showModel && !(narrow && modelInHeader) ? (
    <ModelChip anchorRef={anchorRef} sheet={narrow} />
  ) : null;
  const micButton = (
    <IconButton
      size={buttonSize}
      accessibilityLabel={recording ? 'Stop dictation' : 'Dictate a message'}
      selected={recording}
      loading={transcribing}
      disabled={!online && !recording}
      onPress={onToggleDictation}
      icon={recording ? undefined : Mic}
      renderIcon={recording ? (_color, size) => <Square size={size - 4} color={c.error} fill={c.error} strokeWidth={1.75} /> : undefined}
    />
  );
  const voiceButton =
    !hasContent && !sending && !recording ? (
      <IconButton
        size={buttonSize}
        icon={AudioLines}
        accessibilityLabel="Start voice mode"
        disabled={!online || transcribing}
        onPress={onVoiceMode}
      />
    ) : null;

  return (
    <View ref={anchorRef} style={[styles.anchor, maxWidth ? { maxWidth } : null]}>
      {slashMenu ? (
        // the "/" command menu, just above the text field (it isn't a modal, so you keep typing)
        <View
          style={[styles.slash, { backgroundColor: c.card, borderColor: c.rim, shadowColor: c.shadow }, glassSurface(glass, c.card, dark, 'strong')]}>
          <GlassBackdrop mode={glass} dark={dark} />
          {slashMenu}
        </View>
      ) : null}
      {/* one glass panel for the whole box: its buttons sit on it without glass of their own, Send is the one
          prominent (ink) control */}
      <GlassGroup
        fill={c.card}
        interactive
        style={[
          styles.card,
          compact ? styles.compactCard : [styles.fullCard, narrow && styles.phoneCard],
          { shadowColor: c.shadow, borderColor: focused ? c.faint : c.rim },
          focused ? styles.cardFocused : styles.cardResting,
        ]}>
        {/* while an approval waits the contents are dimmed, never the glass itself */}
        <View style={awaitingApproval && styles.dimmed}>
        <AttachmentTray attachments={attachments} onRemove={onRemoveAttachment} />
        <View style={[styles.inputRow, compact && styles.compactRow]}>
          {compact ? plusButton : null}
          {recordingView ? null : commandChip}
          {recordingView ?? (
            <ComposerTextarea
              inputRef={inputRef}
              minLines={home && !narrow ? homeLines : 1}
              // phones: up to six lines, then it scrolls
              maxLines={narrow ? 6 : undefined}
              value={message}
              onChangeText={(text) => {
                onChangeMessage(text);
                if (slashClosedFor !== null && text !== slashClosedFor) setSlashClosedFor(null);
              }}
              onFocus={() => {
                setFocused(true);
                onFocusChange?.(true);
              }}
              onBlur={() => {
                setFocused(false);
                onFocusChange?.(false);
              }}
              editable={!recording && !transcribing && !awaitingApproval}
              placeholder={placeholder}
              maxLength={4000}
              returnKeyType="send"
              submitBehavior="blurAndSubmit"
              onSubmitEditing={() => {
                if (canSend && !sending) onSend();
              }}
              onKeyPress={onKeyPress}
              aria-label="Message Jarvis"
              // web: the text field owns the "/" menu's list, and says which row is highlighted
              {...(Platform.OS === 'web'
                ? ({
                    'aria-autocomplete': 'list',
                    'aria-haspopup': 'listbox',
                    'aria-expanded': !!slashMenu,
                    'aria-controls': slashMenu ? COMMAND_LIST_ID : undefined,
                    'aria-activedescendant': slashMenu ? slashActiveId : undefined,
                  } as object)
                : null)}
            />
          )}
          {/* phones, while empty: the model ("Auto ⌄") sits beside the microphone */}
          {compact && !code ? chip : null}
          {compact ? micButton : null}
          {compact ? voiceButton : null}
        </View>
        {compact ? null : (
          <View style={styles.toolbar}>
            <View style={styles.side}>
              {plusButton}
              {/* phones: Jarvis Code's mode stays on the left; the model goes beside the microphone */}
              {narrow ? (code ? chip : null) : tools}
            </View>
            <View style={[styles.side, styles.right]}>
              {narrow && code ? null : chip}
              {micButton}
              {voiceButton}
              <SendStopButton
                sending={sending}
                canSend={canSend}
                disabledReason={!online ? 'You are offline' : awaitingApproval ? 'Answer the approval above' : 'Type a message'}
                size={narrow ? 40 : 34}
                onSend={onSend}
                onStop={onStop}
              />
            </View>
          </View>
        )}
        </View>
      </GlassGroup>
      {footer}
      <PlusMenu visible={plusOpen} onClose={() => setPlusOpen(false)} anchorRef={anchorRef} returnFocusRef={plusRef} sheet={narrow} actions={plus} />
      {/* the pickers a "/" command opens (/model, /mode), lined up with the box's left edge */}
      <ComposerPopover
        visible={picker !== null}
        onClose={() => onClosePicker?.()}
        label={picker === 'mode' ? 'Mode' : 'Model'}
        anchorRef={anchorRef}
        returnFocusRef={inputRef as unknown as RefObject<ComponentRef<typeof View> | null>}
        sheet={narrow}
        size={picker === 'model' ? 'large' : 'medium'}
        width={320}>
        {picker === 'mode' && code ? (
          <ModeMenuList
            mode={code.mode}
            onMode={(next) => {
              code.onMode(next);
              onClosePicker?.();
            }}
          />
        ) : picker === 'model' ? (
          <ModelMenuList onDone={() => onClosePicker?.()} />
        ) : null}
      </ComposerPopover>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { width: '100%', position: 'relative', zIndex: 10, overflow: 'visible' },
  card: { width: '100%', borderWidth: 1, borderCurve: 'continuous', overflow: 'hidden', shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  fullCard: { borderRadius: 20, paddingTop: 12, paddingHorizontal: 12, paddingBottom: 8 },
  // phones, once you type: the pill opens into a card with rounder corners
  phoneCard: { borderRadius: 22 },
  // phones, while empty: one 48-point pill row
  compactCard: { borderRadius: 24, paddingVertical: 4, paddingHorizontal: 4 },
  cardResting: { shadowOpacity: 0.06, shadowRadius: 12 },
  cardFocused: { shadowOpacity: 0.14, shadowRadius: 20 },
  dimmed: { opacity: 0.6 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-start' },
  compactRow: { minHeight: 40, alignItems: 'center', gap: 2 },
  toolbar: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0, flexShrink: 1 },
  right: { justifyContent: 'flex-end' },
  // the "/" menu: left-aligned above the box, 360 wide (narrower on a small phone)
  slash: {
    position: 'absolute',
    left: 0,
    width: 360,
    maxWidth: '100%',
    bottom: '100%',
    marginBottom: 8,
    borderWidth: 1,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
    padding: 6,
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
    zIndex: 20,
  },
});
