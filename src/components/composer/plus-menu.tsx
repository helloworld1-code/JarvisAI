import { AudioLines, Camera, FileText, FolderOpen, Globe, Images, Plus, SquareSlash, type LucideIcon } from 'lucide-react-native';
import { useState, type ComponentRef, type RefObject } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { focusRingStyle, useFocusRing, useWebTitle } from '@/components/ui/focus-ring';
import { useAfterClose } from '@/hooks/use-after-close';
import type { CodeMode } from '@/lib/code/task';
import { FONT, usePipColors } from '@/theme/pip';

import { ComposerPopover } from './composer-popover';
import { MenuActionRow, MenuBackRow, MenuSection, MenuSubmenuRow, useMenuLayout } from './menu-rows';
import { ModeMenuList } from './mode-menu';
import { ModelMenuList, useModelLabel } from './model-menu';

/** What the "+" menu can do: only the things the app already does (anything left out is hidden, never broken) */
export type PlusMenuActions = {
  onFiles: () => void;
  onPhotos: () => void;
  /** take a photo: phones only (a computer's browser would just open the file picker again) */
  onCamera?: () => void;
  /** why photos can't be added right now (a Jarvis Code task reads text only) */
  imagesDisabledReason?: string;
  /** why nothing more can be attached (3 items at most) */
  attachDisabledReason?: string;
  /** opens a web search for what you typed */
  onSearchWeb?: () => void;
  /** Jarvis Code with a project folder open: the mode, and choosing another folder */
  code?: { mode: CodeMode; onMode: (mode: CodeMode) => void; onChangeFolder?: () => void };
  /** the model choice applies (Jarvis Chat, and Jarvis Code without a folder) */
  showModel: boolean;
  onVoiceMode?: () => void;
  voiceDisabledReason?: string;
  /** the "/" commands as a list to search (phones; a computer types "/" in the box) */
  onCommands?: () => void;
};

type Page = 'root' | 'model';

/** The "+" button at the bottom left of the message box: 32 points on a computer, 40 on a phone */
export function PlusButton({
  buttonRef,
  expanded,
  loading,
  size,
  onPress,
}: {
  buttonRef: RefObject<ComponentRef<typeof View> | null>;
  expanded: boolean;
  loading: boolean;
  size: 32 | 40;
  onPress: () => void;
}) {
  const c = usePipColors();
  const [hovered, setHovered] = useState(false);
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  useWebTitle(buttonRef, 'Add files and tools');
  return (
    <Pressable
      ref={buttonRef}
      role="button"
      aria-label="Add files and tools"
      aria-haspopup="menu"
      aria-expanded={expanded}
      aria-busy={loading || undefined}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
      hitSlop={Platform.OS === 'web' ? undefined : (44 - size) / 2}
      style={({ pressed }) => [
        styles.plus,
        { width: size, height: size, borderRadius: size === 40 ? 20 : 8 },
        (hovered || pressed || expanded) && { backgroundColor: c.field },
        focusVisible && focusRingStyle(c.ink),
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={c.muted} />
      ) : (
        <Plus size={18} color={hovered || expanded ? c.ink : c.muted} strokeWidth={1.75} />
      )}
    </Pressable>
  );
}

/**
 * The "+" menu: what you can add (a file, photos, a photo from the camera), web search, Jarvis Code's mode as radio
 * rows, the model (a page of its own, with Back), and voice mode. A popover above the message box on a computer and
 * a bottom sheet on a phone, where adding things shows as large tiles at the top.
 */
export function PlusMenu({
  visible,
  onClose,
  anchorRef,
  returnFocusRef,
  sheet,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  anchorRef: RefObject<ComponentRef<typeof View> | null>;
  returnFocusRef: RefObject<ComponentRef<typeof View> | null>;
  sheet: boolean;
  actions: PlusMenuActions;
}) {
  const [page, setPage] = useState<Page>('root');
  const modelLabel = useModelLabel();
  const close = () => {
    setPage('root');
    onClose();
  };
  // an action closes the menu first, then runs (a picker opening over an open menu is confusing)
  const { run: closeThen, onDismissed } = useAfterClose(close);
  const run = (action: () => void) => () => closeThen(action);
  const attachReason = actions.attachDisabledReason;
  const imageReason = attachReason ?? actions.imagesDisabledReason;

  return (
    <ComposerPopover
      visible={visible}
      onClose={close}
      onBack={page === 'root' ? undefined : () => setPage('root')}
      label="Add files and tools"
      anchorRef={anchorRef}
      returnFocusRef={returnFocusRef}
      sheet={sheet}
      size="large"
      width={300}
      pageKey={page}
      onDismissed={onDismissed}>
      {page === 'model' ? (
        <>
          <MenuBackRow title="Model" onBack={() => setPage('root')} />
          <ModelMenuList onDone={close} />
        </>
      ) : (
        <>
          {sheet ? (
            // phones: adding things as large tiles
            <View style={styles.tiles}>
              {actions.onCamera ? <SheetTile icon={Camera} label="Camera" disabledReason={imageReason} onPress={run(actions.onCamera)} /> : null}
              <SheetTile icon={Images} label="Photos" disabledReason={imageReason} onPress={run(actions.onPhotos)} />
              <SheetTile icon={FileText} label="Files" disabledReason={attachReason} onPress={run(actions.onFiles)} />
            </View>
          ) : (
            <MenuSection first>
              <MenuActionRow
                icon={FileText}
                label="Upload a file"
                disabled={!!attachReason}
                disabledReason={attachReason}
                onPress={run(actions.onFiles)}
              />
              <MenuActionRow icon={Images} label="Add photos" disabled={!!imageReason} disabledReason={imageReason} onPress={run(actions.onPhotos)} />
              {actions.onCamera ? (
                <MenuActionRow
                  icon={Camera}
                  label="Take a photo"
                  disabled={!!imageReason}
                  disabledReason={imageReason}
                  onPress={run(actions.onCamera)}
                />
              ) : null}
            </MenuSection>
          )}
          {actions.code ? (
            <>
              <ModeMenuList
                first={sheet}
                mode={actions.code.mode}
                onMode={(mode) => {
                  actions.code?.onMode(mode);
                  close();
                }}
              />
              {actions.code.onChangeFolder ? (
                <MenuSection>
                  <MenuActionRow icon={FolderOpen} label="Open a different folder" onPress={run(actions.code.onChangeFolder)} />
                </MenuSection>
              ) : null}
            </>
          ) : null}
          {actions.onSearchWeb || actions.showModel || actions.onVoiceMode || actions.onCommands ? (
            <MenuSection first={sheet && !actions.code}>
              {actions.onSearchWeb ? (
                <MenuActionRow
                  icon={Globe}
                  label="Search the web"
                  description="Opens Google with what you typed"
                  onPress={run(actions.onSearchWeb)}
                />
              ) : null}
              {actions.showModel ? <MenuSubmenuRow label="Model" value={modelLabel} onPress={() => setPage('model')} /> : null}
              {actions.onVoiceMode ? (
                <MenuActionRow
                  icon={AudioLines}
                  label="Start voice mode"
                  disabled={!!actions.voiceDisabledReason}
                  disabledReason={actions.voiceDisabledReason}
                  onPress={run(actions.onVoiceMode)}
                />
              ) : null}
              {actions.onCommands ? (
                <MenuActionRow icon={SquareSlash} label="Commands" description="Type / in the message box" onPress={run(actions.onCommands)} />
              ) : null}
            </MenuSection>
          ) : null}
        </>
      )}
    </ComposerPopover>
  );
}

/** A large square in the phone sheet (Camera, Photos, Files): at least 72 points */
function SheetTile({
  icon: Icon,
  label,
  disabledReason,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabledReason?: string;
  onPress: () => void;
}) {
  const c = usePipColors();
  const layout = useMenuLayout();
  const { focusVisible, onFocus, onBlur } = useFocusRing();
  const disabled = !!disabledReason;
  return (
    <Pressable
      role={'menuitem' as 'button'}
      aria-label={disabled ? `${label}. ${disabledReason}` : label}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: c.field, minHeight: layout === 'sheet' ? 76 : 72 },
        pressed && styles.pressed,
        disabled && styles.disabled,
        focusVisible && focusRingStyle(c.ink),
      ]}>
      <Icon size={22} color={c.ink} strokeWidth={1.75} />
      <Text numberOfLines={1} style={[styles.tileLabel, { color: c.ink }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plus: { alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', gap: 8, paddingVertical: 6 },
  tile: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 14, borderCurve: 'continuous', paddingVertical: 10 },
  tileLabel: { fontFamily: FONT.medium, fontSize: 13 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
});
