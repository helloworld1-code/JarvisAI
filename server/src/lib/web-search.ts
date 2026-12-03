/**
 * Web search through Groq's built-in browser tool (gpt-oss models): the model decides when to search, Groq runs the
 * search and page reads on its side, and the reply comes back with its own citation marks like 【1†L12-L18】.
 * This file turns that into what the app shows: a short "Searching the web…" note while it works, the reply without
 * the citation marks, and a Sources list of the pages it used at the end.
 */

/** One step Groq reports while browsing (`executed_tools` on a message or a streamed delta) */
export type ExecutedTool = { type?: unknown; name?: unknown; arguments?: unknown; output?: unknown };
export type Source = { title: string; url: string };

const MAX_SOURCES = 5;

function parseArguments(tool: ExecutedTool): Record<string, unknown> {
  if (typeof tool.arguments !== 'string') return {};
  try {
    return JSON.parse(tool.arguments) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** A short line for the thinking area when a search or page read starts (it's reported once without output) */
export function browsingNote(tool: ExecutedTool): string | null {
  if (typeof tool.output === 'string' && tool.output) return null;
  const args = parseArguments(tool);
  if (typeof args.query === 'string' && args.query.trim()) return `\nSearching the web for “${args.query.trim().slice(0, 120)}”…\n`;
  if ('id' in args || 'cursor' in args) return '\nReading a page…\n';
  return null;
}

/** "L3: some text" → "some text" */
const stripLineNumber = (line: string) => line.replace(/^L\d+:\s?/, '').trim();

/** The pages behind a reply: pages it opened (with their address), else the search results (by their site) */
export function collectSources(tools: ExecutedTool[]): Source[] {
  const opened: Source[] = [];
  const listed: Source[] = [];
  for (const tool of tools) {
    if (typeof tool.output !== 'string' || !tool.output) continue;
    const lines = tool.output.split('\n').map(stripLineNumber);
    const urlAt = lines.findIndex((line) => line.startsWith('URL:'));
    const url = (lines[urlAt]?.slice(4).trim() || lines[urlAt + 1] || '').trim();
    if (/^https?:\/\//.test(url) && !/^https?:\/\/(www\.)?exa\.ai\/search/.test(url)) {
      // an opened page: its title is the first line after the address
      const title = lines.slice(urlAt + 1).find((line) => line && line !== url && !line.startsWith('http')) ?? url;
      opened.push({ title: title.replace(/\s+/g, ' ').slice(0, 120), url });
      continue;
    }
    // a results list: 【0†Title†www.site.com】, sometimes wrapped over two lines
    const joined = lines.join(' ');
    for (const match of joined.matchAll(/【\d+†([^†】]+)†([a-z0-9.-]+\.[a-z]{2,})】/gi)) {
      const [, title, site] = match;
      if (title && site) listed.push({ title: title.replace(/\s+/g, ' ').replace(/\\\|/g, '|').trim().slice(0, 120), url: `https://${site}` });
    }
  }
  const seen = new Set<string>();
  return (opened.length ? opened : listed).filter((source) => {
    const key = source.url.replace(/\/+$/, '');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, MAX_SOURCES);
}

/** The Sources list added at the end of a reply (Markdown, so the app shows the links) */
export function sourcesFooter(sources: Source[]): string {
  if (!sources.length) return '';
  const site = (url: string) => new URL(url).hostname.replace(/^www\./, '');
  const lines = sources.map((source) => {
    const host = site(source.url);
    const label = source.title.toLowerCase().includes(host) ? source.title : `${source.title} — ${host}`;
    return `- [${label.replace(/[[\]]/g, '')}](${source.url})`;
  });
  return `\n\n**Sources**\n${lines.join('\n')}`;
}

/**
 * Removes 【…】 citation marks from a reply that arrives in pieces (a mark can be split across pieces). Spaces just
 * before a mark go with it ("chains 【1†L2】." → "chains."), so trailing spaces wait until the next piece shows
 * whether a mark follows.
 */
export function createCitationFilter() {
  let held = '';
  let spaces = '';
  return {
    push(text: string): string {
      held += text;
      let out = '';
      while (held) {
        const open = held.indexOf('【');
        const before = open < 0 ? held : held.slice(0, open);
        if (before) {
          out += spaces + before;
          spaces = '';
        }
        if (open < 0) {
          held = '';
          break;
        }
        const close = held.indexOf('】', open);
        if (close < 0) {
          // wait for the rest of the mark; give up on anything that's clearly not one
          if (held.length - open > 80) {
            out += held.slice(open);
            held = '';
          } else held = held.slice(open);
          break;
        }
        // drop the mark and the spaces right before it (held back from an earlier piece, or at the end of this one)
        spaces = '';
        out = out.replace(/[ \t]+$/, '');
        held = held.slice(close + 1);
      }
      // hold back trailing spaces: a mark may come next
      const trailing = /[ \t]+$/.exec(out)?.[0] ?? '';
      if (trailing && !held) {
        spaces += trailing;
        out = out.slice(0, -trailing.length);
      }
      return out;
    },
    flush(): string {
      const rest = spaces + held;
      held = '';
      spaces = '';
      return rest;
    },
  };
}

export function stripCitations(text: string) {
  const filter = createCitationFilter();
  return filter.push(text) + filter.flush();
}
