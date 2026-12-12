// Types for commands.js, the "/" commands shared by the app (src/lib/commands.ts) and this terminal app.

export type CommandGroup = 'Chat' | 'Code' | 'Conversation' | 'App';
export type CommandType = 'action' | 'picker' | 'prompt' | 'argument';
export type CommandSide = 'chat' | 'code';
export type CommandDevice = 'web' | 'desktop' | 'phone' | 'terminal';

export type Command = {
  /** what you type after "/" */
  name: string;
  /** a hint for the text that follows it ("<title>") */
  args?: string;
  group: CommandGroup;
  type: CommandType;
  description: string;
  /** what it does in the terminal, when that differs from the app */
  terminalDescription?: string;
  sides: CommandSide[];
  devices: CommandDevice[];
  /** asks before it runs */
  confirm?: boolean;
  /** a prompt command's message; {args} is replaced by what you type after the command */
  prompt?: string;
};

export type CommandMatch = { command: Command; positions: number[] };

export const COMMAND_REGISTRY: Command[];
export const COMMAND_GROUPS: CommandGroup[];
export function commandsFor(device: CommandDevice, side?: CommandSide): Command[];
export function findCommand(name: string): Command | undefined;
export function describeCommand(command: Command, device: CommandDevice): string;
export function commandPrompt(command: Command, args?: string): string;
export function parseCommandLine(text: string): { name: string; args: string } | null;
export function matchCommand(name: string, query: string): { score: number; positions: number[] } | null;
export function filterCommands(commands: Command[], query: string): CommandMatch[];
