import { ImageIcon } from 'lucide-react-native';
import { useRef, useState, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';

import { FREE_MODELS, modelById, modelGroup, setModelChoice, useModelChoice } from '@/lib/jarvis-models';
import { usePipColors } from '@/theme/pip';

import { ComposerChip } from './composer-chip';
import { ComposerPopover } from './composer-popover';
import { MenuNote, MenuRadioRow, MenuSection } from './menu-rows';

// the models grouped by the company that made them, in list order (all the NVIDIA models together, and so on)
const MODEL_GROUPS = FREE_MODELS.reduce<{ maker: string; models: typeof FREE_MODELS }[]>((groups, model) => {
  // the Groq models in one group (fast, free); the rest by who made them
  const name = modelGroup(model);
  const group = groups.find((item) => item.maker === name);
  if (group) group.models.push(model);
  else groups.push({ maker: name, models: [model] });
  return groups;
}, []);

/** What the model chip says: "Auto", or the model you picked */
export function useModelLabel() {
  const choice = useModelChoice();
  return choice.mode === 'auto' ? 'Auto' : (modelById(choice.modelId)?.name ?? 'Auto');
}

/** The model choices: Auto first, then the free models by who makes them. Picking one closes the menu. */
export function ModelMenuList({ onDone }: { onDone: () => void }) {
  const c = usePipColors();
  const choice = useModelChoice();
  return (
    <>
      <MenuSection first>
        <MenuRadioRow
          label="Auto"
          description="Jarvis picks a free model for each message"
          checked={choice.mode === 'auto'}
          onPress={() => {
            setModelChoice({ ...choice, mode: 'auto' });
            onDone();
          }}
        />
      </MenuSection>
      {MODEL_GROUPS.map((group) => (
        <MenuSection key={group.maker} title={group.maker}>
          {group.models.map((model) => (
            <MenuRadioRow
              key={model.id}
              label={model.name}
              description={model.detail}
              checked={choice.mode === 'manual' && choice.modelId === model.id}
              tag={
                model.images ? (
                  <View accessibilityLabel="Reads images" style={styles.tag}>
                    <ImageIcon size={14} color={c.muted} strokeWidth={1.75} />
                  </View>
                ) : null
              }
              onPress={() => {
                setModelChoice({ mode: 'manual', modelId: model.id });
                onDone();
              }}
            />
          ))}
        </MenuSection>
      ))}
      <MenuNote>
        If the model you pick is busy, Auto answers instead and Jarvis tells you. Free models may keep prompts to improve their service, so don&apos;t
        share anything private.
      </MenuNote>
    </>
  );
}

/** The toolbar's model chip ("Auto ⌄"), opening the model list above the message box (a sheet on phones) */
export function ModelChip({ anchorRef, sheet }: { anchorRef: RefObject<ComponentRef<typeof View> | null>; sheet: boolean }) {
  const label = useModelLabel();
  const chipRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <ComposerChip
        chipRef={chipRef}
        label={label}
        accessibilityLabel={`Model: ${label}. Change model`}
        tooltip="Choose a model"
        expanded={open}
        onPress={() => setOpen(true)}
      />
      <ComposerPopover
        visible={open}
        onClose={() => setOpen(false)}
        label="Model"
        anchorRef={anchorRef}
        returnFocusRef={chipRef}
        align="right"
        sheet={sheet}
        size="large"
        width={320}>
        <ModelMenuList onDone={() => setOpen(false)} />
      </ComposerPopover>
    </>
  );
}

const styles = StyleSheet.create({
  tag: { width: 16, alignItems: 'center' },
});
