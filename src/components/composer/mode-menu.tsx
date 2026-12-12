import { useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Platform, View } from 'react-native';

import { CODE_MODES, codeModeInfo, type CodeMode } from '@/lib/code/task';

import { ComposerChip } from './composer-chip';
import { ComposerPopover } from './composer-popover';
import { MenuNote, MenuRadioRow, MenuSection } from './menu-rows';

/** Jarvis Code's four modes (Manual, Accept edits, Auto, Plan) as radio rows, with the Shift+Tab hint on the web */
export function ModeMenuList({ mode, onMode, first = true }: { mode: CodeMode; onMode: (mode: CodeMode) => void; first?: boolean }) {
  return (
    <MenuSection title="Mode" first={first}>
      {CODE_MODES.map((option) => (
        <MenuRadioRow
          key={option.id}
          label={option.label}
          description={option.detail}
          checked={option.id === mode}
          onPress={() => onMode(option.id)}
        />
      ))}
      <MenuNote>
        {Platform.OS === 'web' ? 'Shift+Tab in the message box to cycle. ' : ''}Every mode stays inside your folder and never opens secret files.
      </MenuNote>
    </MenuSection>
  );
}

/** The toolbar's mode chip in Jarvis Code with a folder open ("Manual ⌄"), opening the four modes */
export function ModeChip({
  mode,
  onMode,
  anchorRef,
  sheet,
}: {
  mode: CodeMode;
  onMode: (mode: CodeMode) => void;
  anchorRef: RefObject<ComponentRef<typeof View> | null>;
  sheet: boolean;
}) {
  const chipRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const info = codeModeInfo(mode);
  return (
    <>
      <ComposerChip
        chipRef={chipRef}
        label={info.label}
        accessibilityLabel={`Mode: ${info.label}. ${info.detail} Change mode`}
        tooltip="Change mode (Shift+Tab)"
        expanded={open}
        onPress={() => setOpen(true)}
      />
      <ComposerPopover
        visible={open}
        onClose={() => setOpen(false)}
        label="Mode"
        anchorRef={anchorRef}
        returnFocusRef={chipRef}
        align="right"
        sheet={sheet}
        width={320}>
        <ModeMenuList
          mode={mode}
          onMode={(next) => {
            onMode(next);
            setOpen(false);
          }}
        />
      </ComposerPopover>
    </>
  );
}
