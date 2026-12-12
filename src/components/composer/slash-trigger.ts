/**
 * The hook for the "/" command menu (built in the next step): while the message starts with "/" and you are still
 * typing the command's name (no space yet), this gives what follows the slash ("" right after typing "/"). The
 * Composer then shows whatever its `renderSlashMenu` returns in a popover above the text field.
 */
export function slashQuery(text: string): string | null {
  const match = /^\/(\S*)$/.exec(text);
  return match ? (match[1] ?? '') : null;
}
