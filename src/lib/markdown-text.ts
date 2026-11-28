import { createMarkdownIt } from '@ronradtke/react-native-markdown-display';

const replyTextParser = createMarkdownIt();

/** Turns a Markdown reply into readable plain text for copying, sharing and speech. */
export function markdownToPlainText(markdown: string) {
  return replyTextParser.render(markdown)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li(?:\s[^>]*)?>/gi, '• ')
    .replace(/<\/(?:p|h[1-6]|li|blockquote|pre|tr)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
