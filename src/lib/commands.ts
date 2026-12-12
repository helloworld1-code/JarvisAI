import { Platform } from 'react-native';

import { isDesktopApp } from '@/lib/desktop-signin';

import type { CommandDevice } from '../../cli/lib/commands.js';

// The "/" commands come from one list, kept in the terminal app's package (cli/lib/commands.js) so it ships with
// it, and shared with the website and the phone and desktop apps from here.
export {
  COMMAND_GROUPS,
  COMMAND_REGISTRY,
  commandPrompt,
  commandsFor,
  describeCommand,
  filterCommands,
  findCommand,
  parseCommandLine,
} from '../../cli/lib/commands.js';
export type { Command, CommandDevice, CommandGroup, CommandMatch, CommandSide, CommandType } from '../../cli/lib/commands.js';

/** Which of the registry's devices this is: the desktop app, the website, or the Android app */
export function appDevice(): CommandDevice {
  if (Platform.OS !== 'web') return 'phone';
  return isDesktopApp() ? 'desktop' : 'web';
}
