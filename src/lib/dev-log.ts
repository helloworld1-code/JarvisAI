/**
 * Warnings for developers only. Release builds print nothing, so error details (server addresses, request data)
 * never show up in a user's browser console.
 */
export function devWarn(...details: unknown[]) {
  if (__DEV__) console.warn(...details);
}
