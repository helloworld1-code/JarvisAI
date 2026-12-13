import { ChevronDown } from 'lucide-react-native';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import type { CodeStatus } from '@/components/chat/code-work';
import { ComposerPopover } from '@/components/composer/composer-popover';
import { ModelMenuList, useModelLabel } from '@/components/composer/model-menu';
import { GlassButton, GlassGroup, MaterialFallback } from '@/components/glass';
import { focusRingStyle, useFocusRing } from '@/components/ui/focus-ring';
import { FONT, usePipColors } from '@/theme/pip';

/** The icons the bar uses, drawn by the chat screen so they match its other icons (SF Symbols on iOS) */
export type PhoneBarIcon = 'line.3.horizontal' | 'info.circle' | 'eyeglasses' | 'ellipsis' | 'square.and.pencil';

type Props = {
  /** the top safe area: the bar's material reaches up under the status bar */
  topInset: number;
  title: string;
  /** "Auto ⌄" under the title, opening the model list as a sheet (left out in Jarvis Code with a folder open) */
  showModel: boolean;
  /** Jarvis Code: what the task is doing, under the title (nothing while idle) */
  codeStatus: CodeStatus | null;
  renderIcon: (name: PhoneBarIcon, fallback: string, color: string, size: number) => ReactNode;
  onOpenDrawer: () => void;
  /** Jarvis Code's session info sheet (folder, files, changes) */
  sessionInfo?: { open: boolean; onPress: () => void };
  /** the incognito toggle; left out where it isn't offered */
  incognito?: { on: boolean; onToggle: () => void };
  /** ⋯: the open chat's actions (rename, move to project, delete) */
  onChatActions?: () => void;
  onNewChat: () => void;
  newChatLabel: string;
  /** under the bar's row (the project banner); it moves with the bar */
  children?: ReactNode;
  /** the bar floats over the thread: its height, so the thread starts under it */
  onHeight: (height: number) => void;
};

const STATUS_LABEL: Record<Exclude<CodeStatus, 'idle'>, string> = { running: 'Running', needs: 'Needs you', error: 'Error' };

/**
 * The chat screen's top bar on phones (under 768 points): [☰] · the title, with the model ("Auto ⌄") small under it ·
 * [⋯] [✎] on the right. It floats over the thread on the glass layer (a solid bar on Android and in most browsers), so
 * the messages scroll up under it. Its buttons sit on the bar's material, so they draw solid (never glass on glass).
 */
export function PhoneTopBar({
  topInset,
  title,
  showModel,
  codeStatus,
  renderIcon,
  onOpenDrawer,
  sessionInfo,
  incognito,
  onChatActions,
  onNewChat,
  newChatLabel,
  children,
  onHeight,
}: Props) {
  const c = usePipColors();
  const modelLabel = useModelLabel();
  const modelRef = useRef<ComponentRef<typeof View>>(null);
  const [modelOpen, setModelOpen] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const status = codeStatus && codeStatus !== 'idle' ? codeStatus : null;
  const statusColor = status === 'needs' ? c.warning : status === 'error' ? c.error : c.faint;

  // a new chat has no title on phones, so nothing is drawn there
  const titleText = title ? (
    <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: c.ink }]}>
      {title}
    </Text>
  ) : null;

  return (
    <MaterialFallback
      fill={c.page}
      onLayout={(event: LayoutChangeEvent) => onHeight(Math.round(event.nativeEvent.layout.height))}
      style={[styles.bar, { paddingTop: topInset, borderBottomColor: c.rim }]}>
      <View style={styles.row}>
        <GlassButton accessibilityLabel="Open navigation" hitSlop={4} onPress={onOpenDrawer}>
          {renderIcon('line.3.horizontal', '☰', c.ink, 20)}
        </GlassButton>

        <View style={styles.titleBlock}>
          {showModel && !status ? (
            // the whole title area opens the model list: the title, with "Auto ⌄" under it
            <Pressable
              ref={modelRef}
              role="button"
              aria-label={`${title}. Model: ${modelLabel}. Change model`}
              aria-haspopup="menu"
              aria-expanded={modelOpen}
              onPress={() => setModelOpen(true)}
              onFocus={onFocus}
              onBlur={onBlur}
              style={({ pressed }) => [styles.titleButton, pressed && styles.pressed, focusVisible && focusRingStyle(c.ink)]}>
              {titleText}
              <View style={styles.subRow}>
                <Text numberOfLines={1} style={[styles.sub, { color: c.muted }]}>
                  {modelLabel}
                </Text>
                <ChevronDown size={13} color={c.muted} strokeWidth={2} />
              </View>
            </Pressable>
          ) : (
            <View style={styles.titleButton}>
              {titleText}
              {status ? (
                <View style={styles.subRow}>
                  <Text numberOfLines={1} accessibilityLiveRegion="polite" style={[styles.sub, { color: statusColor }]}>
                    {STATUS_LABEL[status]}
                  </Text>
                  {showModel ? (
                    <Pressable
                      ref={modelRef}
                      role="button"
                      aria-label={`Model: ${modelLabel}. Change model`}
                      aria-haspopup="menu"
                      aria-expanded={modelOpen}
                      hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
                      onPress={() => setModelOpen(true)}
                      style={({ pressed }) => [styles.subRow, pressed && styles.pressed]}>
                      <Text numberOfLines={1} style={[styles.sub, { color: c.muted }]}>
                        {` · ${modelLabel}`}
                      </Text>
                      <ChevronDown size={13} color={c.muted} strokeWidth={2} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          )}
        </View>

        <GlassGroup spacing={6} style={styles.actions}>
          {sessionInfo ? (
            <GlassButton
              accessibilityLabel="Session info"
              accessibilityHint="Shows the folder, its files and the changes"
              ariaExpanded={sessionInfo.open}
              hitSlop={4}
              onPress={sessionInfo.onPress}>
              {renderIcon('info.circle', 'ⓘ', c.ink, 20)}
            </GlassButton>
          ) : null}
          {incognito ? (
            // switched on it is a solid ink circle
            <GlassButton
              accessibilityLabel={incognito.on ? 'Turn off incognito mode' : 'Turn on incognito mode'}
              selected={incognito.on}
              solid={incognito.on ? { fill: c.ink } : undefined}
              hitSlop={4}
              onPress={incognito.onToggle}>
              {renderIcon('eyeglasses', '◉', incognito.on ? c.buttonText : c.ink, 20)}
            </GlassButton>
          ) : null}
          {onChatActions ? (
            <GlassButton accessibilityLabel="Chat actions" ariaHasPopup="dialog" hitSlop={4} onPress={onChatActions}>
              {renderIcon('ellipsis', '⋯', c.ink, 20)}
            </GlassButton>
          ) : null}
          <GlassButton accessibilityLabel={newChatLabel} hitSlop={4} onPress={onNewChat}>
            {renderIcon('square.and.pencil', '✎', c.ink, 19)}
          </GlassButton>
        </GlassGroup>
      </View>
      {children}

      {showModel ? (
        <ComposerPopover
          visible={modelOpen}
          onClose={() => setModelOpen(false)}
          label="Model"
          anchorRef={modelRef}
          returnFocusRef={modelRef}
          sheet
          size="large"
          width={320}>
          <ModelMenuList onDone={() => setModelOpen(false)} />
        </ComposerPopover>
      ) : null}
    </MaterialFallback>
  );
}

const styles = StyleSheet.create({
  // over the thread, edge to edge, with a hairline under it
  bar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  titleBlock: { flex: 1, minWidth: 0, alignItems: 'center' },
  titleButton: { maxWidth: '100%', minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 12 },
  title: { fontFamily: FONT.medium, fontSize: 16, lineHeight: 20, letterSpacing: -0.2, textAlign: 'center' },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 2, maxWidth: '100%' },
  sub: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 16, flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pressed: { opacity: 0.68 },
});
