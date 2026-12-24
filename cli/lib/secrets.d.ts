// Types for secrets.js, the files Jarvis Code never opens, shared by the app (src/lib/code/folder.ts) and this terminal app.

export const OFF_LIMITS: string;
export const KEY_INSIDE: string;
/** True for a path Jarvis Code never opens. Names are separated by "/", and a folder's path ends with one. */
export function isSecretPath(path: string): boolean;
/** True for text with a private key in it, whatever the file is called */
export function holdsPrivateKey(text: string): boolean;
