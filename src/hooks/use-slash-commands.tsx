import { useMemo, useState } from 'react';

import { CommandMenu, commandOptionId, type CommandItem } from '@/components/composer/command-menu';
import { slashQuery } from '@/components/composer/slash-trigger';
import { appDevice, COMMAND_REGISTRY, commandPrompt, filterCommands, parseCommandLine, type Command, type CommandSide } from '@/lib/commands';

/** What the chat screen does for each command it has (a command with no handler here isn't shown) */
export type CommandHandlers = Partial<Record<string, (args: string) => void>>;

export type CommandPicker = 'model' | 'mode';

/** Commands this hook runs itself: /help opens the list, /model and /mode open their pickers */
const BUILT_IN = new Set(['help', 'model', 'mode']);

/**
 * The "/" commands in the message box, from the shared list (cli/lib/commands.js): the menu above the box while you
 * type "/" and a name, the keys for it, the chip of a command that waits for text (/rename, /plan), the model and
 * mode pickers, the phone sheet, and what Send does when the message is a command. Prompt commands fill the box with
 * their message for you to edit and send.
 */
export function useSlashCommands({
  message,
  setMessage,
  focusInput,
  side,
  narrow,
  handlers,
  disabled = {},
  onSendMessage,
}: {
  message: string;
  setMessage: (text: string) => void;
  focusInput: () => void;
  side: CommandSide;
  narrow: boolean;
  handlers: CommandHandlers;
  /** commands that can't run right now, and why ("Open a folder first") */
  disabled?: Partial<Record<string, string | undefined>>;
  /** sends the message as an ordinary message */
  onSendMessage: () => void;
}) {
  const device = appDevice();
  const [highlight, setHighlight] = useState({ query: '', index: 0 });
  const [chip, setChip] = useState<Command | null>(null);
  const [picker, setPicker] = useState<CommandPicker | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const handlerNames = Object.keys(handlers).sort().join(' ');
  // the commands for this side and device that this screen can run; the website also lists the desktop app's own
  // commands, switched off
  const available = useMemo(
    () =>
      COMMAND_REGISTRY.filter(
        (command) =>
          command.sides.includes(side) &&
          (command.devices.includes(device) || (device === 'web' && command.devices.includes('desktop'))) &&
          (command.type === 'prompt' || BUILT_IN.has(command.name) || handlerNames.split(' ').includes(command.name)),
      ),
    [side, device, handlerNames],
  );

  const reasonFor = (command: Command) => (!command.devices.includes(device) ? 'Desktop & terminal only' : disabled[command.name]);

  const itemsFor = (query: string): CommandItem[] =>
    filterCommands(available, query).map(({ command, positions }) => ({ command, positions, disabledReason: reasonFor(command) }));

  const query = chip ? null : slashQuery(message);
  const items = query === null ? [] : itemsFor(query);
  const activeIndex = query !== null && highlight.query === query ? Math.min(highlight.index, Math.max(0, items.length - 1)) : 0;
  const activeItem = items[activeIndex];

  /** Runs a command with what was typed after it */
  const run = (command: Command, args: string) => {
    if (reasonFor(command)) return;
    if (command.type === 'prompt') {
      // the ready-made message goes in the box, to edit and send; one that needs more ("Translate … into") waits
      const text = commandPrompt(command, args);
      setMessage(command.args && !args ? `${text} ` : text);
      focusInput();
      return;
    }
    if (command.type === 'argument' && !args) {
      setChip(command);
      setMessage('');
      focusInput();
      return;
    }
    setMessage('');
    if (command.name === 'help') {
      // phones: the sheet with every command; a computer: the menu, by typing "/" for you
      if (narrow) setSheetOpen(true);
      else {
        setMessage('/');
        focusInput();
      }
      return;
    }
    if (command.name === 'model' || command.name === 'mode') {
      setPicker(command.name);
      return;
    }
    handlers[command.name]?.(args);
  };

  const pick = (item: CommandItem | undefined) => {
    if (item && !item.disabledReason) run(item.command, '');
  };

  /** Keys typed while the menu shows: ↑/↓ move, Enter or Tab picks; with nothing found, Enter sends the message */
  const onSlashKey = (key: string) => {
    if (query === null || !items.length) return false;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const step = key === 'ArrowDown' ? 1 : -1;
      setHighlight({ query, index: (activeIndex + step + items.length) % items.length });
      return true;
    }
    if (key === 'Enter' || key === 'Tab') {
      pick(activeItem);
      return true;
    }
    return false;
  };

  const renderSlashMenu = (typed: string) => (
    <CommandMenu
      items={items}
      activeIndex={activeIndex}
      grouped={!typed}
      layout="popover"
      emptyText="No command found — press Enter to send as a message"
      onPick={(index) => pick(items[index])}
      onHover={(index) => setHighlight({ query: typed, index })}
    />
  );

  /** Send: a waiting command gets the text; a typed command ("/rename Trip") runs; anything else is a message */
  const send = () => {
    if (chip) {
      const args = message.trim();
      if (!args) return;
      setChip(null);
      setMessage('');
      handlers[chip.name]?.(args);
      return;
    }
    // a name still being typed with the menu open ("/mo", or the phone keyboard's send key): the highlighted command
    if (query !== null && activeItem) {
      pick(activeItem);
      return;
    }
    const typed = parseCommandLine(message);
    const command = typed ? available.find((item) => item.name === typed.name) : undefined;
    if (typed && command && !reasonFor(command)) run(command, typed.args);
    else onSendMessage();
  };

  return {
    renderSlashMenu,
    onSlashKey,
    /** the highlighted row, for aria-activedescendant on the message box */
    activeOptionId: activeItem ? commandOptionId(activeItem.command.name) : undefined,
    send,
    chip,
    removeChip: () => {
      setChip(null);
      focusInput();
    },
    picker,
    closePicker: () => setPicker(null),
    sheetOpen,
    openSheet: () => setSheetOpen(true),
    closeSheet: () => setSheetOpen(false),
    itemsFor,
    /** runs a command picked in the phone sheet */
    pickFromSheet: (item: CommandItem) => pick(item),
  };
}
