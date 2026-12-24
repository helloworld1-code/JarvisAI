/**
 * For JSON.parse and JSON.stringify: every text as the database can keep it. Postgres refuses half an emoji (a page
 * title or a line of code cut at a length limit) and zero characters in its JSON columns, and one of them would keep a
 * whole chat from being saved. Half an emoji becomes "�".
 */
export const storableText = (_key: string, value: unknown) => (typeof value === 'string' ? value.toWellFormed().replaceAll('\0', '') : value);
