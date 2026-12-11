/**
 * Checked citations for web answers.
 *
 * Groq's browser tool (gpt-oss models) reports every search and every page it read (`executed_tools`), and the
 * model marks each fact it took from a page with 【cursor†Lstart-Lend】: the cursor is the tool's index, the lines are
 * lines of that page. Here every mark is checked against the page it names (the lines must exist and share words with
 * the sentence), mapped to the page's real address and title as the provider reported them, and renumbered [1], [2]…
 * in order of first citation. A sentence whose marks all fail is left out.
 *
 * Answers written from earlier findings (a research run's final answer) cite with [n] numbers instead; those are
 * checked against the lines each source was first cited for.
 */

export type CitedSource = {
  id: number;
  title: string;
  publisher: string;
  domain: string;
  url: string;
  faviconUrl: string | null;
};

/** One browsing step as Groq reports it, on a message or a streamed delta */
export type BrowserTool = {
  index?: unknown;
  type?: unknown;
  arguments?: unknown;
  output?: unknown;
  search_results?: { results?: { title?: unknown; url?: unknown }[] | null } | null;
};

type Entry = { k: number; start: number; end: number; title: string; url: string };
type Page =
  | { kind: 'search'; lines: Map<number, string>; entries: Entry[] }
  | { kind: 'page'; lines: Map<number, string>; url: string; heading: string };
type Candidate = { url: string; title: string; evidence: string; score: number };

const MAX_SOURCES = 20;
const MAX_EVIDENCE = 6_000;

const STOPWORDS = new Set(
  (
    'the and for are was were with that this these those from into its has have had not but also than then they their them ' +
    'which who whom whose what when where while about over under after before between among more most less least very such ' +
    'only other some any each both all can could would should will may might must been being does did per via his her our ' +
    'your you yes own same too just like onto upon one two how why there here out off itself been was is are an as at by ' +
    'it of on or to in be do if no so up we he she i a'
  ).split(' '),
);

/** A rough word stem, so "states"/"state" and "launched"/"launch" count as the same word */
function stem(word: string) {
  if (/\d/.test(word) || word.length <= 4) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 6) return word.slice(0, -3);
  if (word.endsWith('ed') && word.length > 5) return word.slice(0, -2);
  if (/(?:ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

/** The words of a text that carry meaning, lower-cased and stemmed */
export function keywords(text: string): Set<string> {
  const set = new Set<string>();
  const plain = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  for (const word of plain.split(/[^\p{L}\p{N}]+/u)) {
    if (!word || STOPWORDS.has(word)) continue;
    if (word.length < 3 && !/\d/.test(word)) continue;
    set.add(stem(word));
  }
  return set;
}

/** Words two texts share; long words also match by their start ("attract"/"attraction", "declare"/"declaration") */
function overlap(claim: Set<string>, source: Set<string>) {
  const byStart = new Map<string, string[]>();
  for (const word of source) {
    if (word.length < 6 || /\d/.test(word)) continue;
    const start = word.slice(0, 6);
    byStart.set(start, [...(byStart.get(start) ?? []), word]);
  }
  let shared = 0;
  for (const word of claim) {
    if (source.has(word)) shared += 1;
    else if (word.length >= 6 && !/\d/.test(word)) {
      const close = (byStart.get(word.slice(0, 6)) ?? []).some((other) => {
        let same = 0;
        while (same < word.length && same < other.length && word[same] === other[same]) same += 1;
        return same >= 0.75 * Math.min(word.length, other.length);
      });
      if (close) shared += 1;
    }
  }
  return shared;
}

/** Enough shared words for the lines to plausibly back the sentence (lenient: answers paraphrase) */
function needed(claim: Set<string>) {
  if (claim.size <= 2) return 1;
  if (claim.size <= 8) return 2;
  return Math.min(4, Math.ceil(claim.size * 0.2));
}

/** Only real web pages: http(s), no credentials, a sensible length */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2_000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** The same page whatever its fragment, letter case of the host, or trailing slash */
function pageKey(url: string) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  } catch {
    return url;
  }
}

const hostOf = (url: string) => new URL(url).hostname.toLowerCase();
const siteOf = (url: string) => hostOf(url).replace(/^www\./, '');

/** "L12: text" lines; a line that wrapped without its own number is joined to the one before */
function parseLines(output: string) {
  const lines = new Map<number, string>();
  let last = -1;
  for (const raw of output.split('\n')) {
    const match = /^L(\d+): ?(.*)$/.exec(raw);
    if (match) {
      last = Number(match[1]);
      lines.set(last, match[2] ?? '');
    } else if (last >= 0) lines.set(last, `${lines.get(last) ?? ''} ${raw}`);
  }
  return lines;
}

/** The cited lines and a few around them (the model's line numbers are often a little off) */
function linesText(lines: Map<number, string>, start: number, end: number) {
  const parts: string[] = [];
  for (let line = Math.max(0, start - 3); line <= end + 3; line += 1) {
    const text = lines.get(line);
    if (text) parts.push(text);
  }
  return parts.join(' ');
}

const cleanTitle = (text: string) =>
  text
    .replace(/\\\|/g, '|')
    .replace(/[*_#`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

/** A search-results page: entries like 【3†Title†www.site.com】, matched to the provider's result list */
function parseSearch(tool: BrowserTool, lines: Map<number, string>): Page {
  const results = Array.isArray(tool.search_results?.results) ? tool.search_results.results : [];
  const numbers = [...lines.keys()].sort((a, b) => a - b);
  let joined = '';
  const starts: { line: number; at: number }[] = [];
  for (const line of numbers) {
    starts.push({ line, at: joined.length });
    joined += `${lines.get(line) ?? ''}\n`;
  }
  const lineAt = (offset: number) => {
    let found = numbers[0] ?? 0;
    for (const start of starts) {
      if (start.at > offset) break;
      found = start.line;
    }
    return found;
  };
  const entries: Entry[] = [];
  for (const match of joined.matchAll(/【(\d+)†([^†】]+)†([^】]+)】/g)) {
    const k = Number(match[1]);
    const result = results[k];
    const url = safeUrl(result?.url);
    const site = (match[3] ?? '').replace(/\s+/g, '').toLowerCase().replace(/^www\./, '');
    // the provider's own address for this entry, and only if it is on the site the entry names
    if (!url || siteOf(url) !== site) continue;
    const title = cleanTitle(typeof result?.title === 'string' && result.title.trim() ? result.title : (match[2] ?? ''));
    const at = match.index ?? 0;
    entries.push({ k, start: lineAt(at), end: lineAt(at + match[0].length - 1), title, url });
  }
  return { kind: 'search', lines, entries };
}

/** The pages Jarvis read for one answer, and the sources cited from them so far */
export function createSourceBook(onSource?: (source: CitedSource) => void) {
  const pages = new Map<number, Page>();
  const titles = new Map<string, string>();
  const sources: CitedSource[] = [];
  const byKey = new Map<string, CitedSource>();
  const evidence = new Map<number, string>();
  let searches = 0;

  const add = (tool: BrowserTool) => {
    if (typeof tool.output !== 'string' || !tool.output || typeof tool.index !== 'number') return;
    const lines = parseLines(tool.output);
    const urlLine = [...lines.values()].find((line) => line.startsWith('URL:'))?.slice(4).trim() ?? '';
    if (tool.type === 'browser_search' || /^https?:\/\/(www\.)?exa\.ai\/search/.test(urlLine)) {
      const page = parseSearch(tool, lines);
      if (page.kind === 'search') for (const entry of page.entries) titles.set(pageKey(entry.url), entry.title);
      pages.set(tool.index, page);
      searches += 1;
      return;
    }
    const provided = Array.isArray(tool.search_results?.results) ? tool.search_results.results[0]?.url : undefined;
    const url = safeUrl(provided) ?? safeUrl(urlLine);
    if (!url) return;
    const numbers = [...lines.keys()].sort((a, b) => a - b);
    const heading = numbers.map((line) => lines.get(line) ?? '').find((text) => text.trim() && !text.startsWith('URL:')) ?? '';
    pages.set(tool.index, { kind: 'page', lines, url, heading: cleanTitle(heading) });
  };

  const cite = (candidate: Candidate) => {
    const key = pageKey(candidate.url);
    let source = byKey.get(key);
    if (!source) {
      if (sources.length >= MAX_SOURCES) return null;
      const site = siteOf(candidate.url);
      source = {
        id: sources.length + 1,
        title: candidate.title || site,
        publisher: site,
        domain: site,
        url: candidate.url,
        faviconUrl: `${new URL(candidate.url).origin}/favicon.ico`,
      };
      sources.push(source);
      byKey.set(key, source);
      onSource?.(source);
    }
    const before = evidence.get(source.id) ?? '';
    if (before.length < MAX_EVIDENCE) evidence.set(source.id, `${before} ${candidate.evidence}`.slice(0, MAX_EVIDENCE));
    return source.id;
  };

  const pageCandidate = (page: Extract<Page, { kind: 'page' }>, start: number, end: number, claim: Set<string>): Candidate | null => {
    if (!page.lines.has(start) && !page.lines.has(end)) return null;
    const text = linesText(page.lines, start, end);
    if (!text.trim()) return null;
    const title = titles.get(pageKey(page.url)) ?? (page.heading || siteOf(page.url));
    return { url: page.url, title, evidence: text, score: overlap(claim, keywords(`${title} ${text}`)) };
  };

  /** The source ids a mark stands for, or none when it can't be backed up */
  const resolve = (cursor: number, start: number, end: number, claim: Set<string>): number[] => {
    if (end < start || end - start > 400) return [];
    const need = needed(claim);
    const page = pages.get(cursor);
    // the same lines on the other pages it opened: the model sometimes names the wrong cursor
    const others = [...pages.entries()]
      .filter(([index, other]) => index !== cursor && other.kind === 'page')
      .map(([, other]) => pageCandidate(other as Extract<Page, { kind: 'page' }>, start, end, claim))
      .filter((candidate): candidate is Candidate => candidate !== null && candidate.score >= need)
      .sort((a, b) => b.score - a.score);

    if (page?.kind === 'page') {
      const own = pageCandidate(page, start, end, claim);
      if (own && own.score >= need) return [cite(own)].filter((id): id is number => id !== null);
      return others[0] ? [cite(others[0])].filter((id): id is number => id !== null) : [];
    }
    if (page?.kind === 'search') {
      const listed = page.entries
        .filter((entry) => entry.end >= start - 1 && entry.start <= end + 1)
        .map((entry): Candidate => ({ url: entry.url, title: entry.title, evidence: entry.title, score: overlap(claim, keywords(entry.title)) }))
        .filter((candidate) => candidate.score >= Math.min(need, 2))
        .sort((a, b) => b.score - a.score);
      // a page it actually read beats a line in the results list
      if (others[0] && others[0].score > (listed[0]?.score ?? 0)) return [cite(others[0])].filter((id): id is number => id !== null);
      return listed
        .slice(0, 2)
        .map(cite)
        .filter((id): id is number => id !== null);
    }
    return others[0] ? [cite(others[0])].filter((id): id is number => id !== null) : [];
  };

  /** Whether source n backs a sentence, judged by the lines it was cited for */
  const backs = (id: number, claim: Set<string>) => {
    const source = sources[id - 1];
    if (!source) return false;
    return overlap(claim, keywords(`${source.title} ${evidence.get(id) ?? ''}`)) >= needed(claim);
  };

  /** What a browsing step that just started is doing, for the status line in the app */
  const describe = (tool: BrowserTool): { kind: 'search'; query: string } | { kind: 'read'; site: string | null } | null => {
    let args: Record<string, unknown> = {};
    try {
      if (typeof tool.arguments === 'string') args = JSON.parse(tool.arguments) as Record<string, unknown>;
    } catch {
      return null;
    }
    if (typeof args.query === 'string' && args.query.trim()) return { kind: 'search', query: args.query.trim().slice(0, 120) };
    if (!('id' in args) && !('cursor' in args)) return null;
    const direct = safeUrl(args.id);
    if (direct) return { kind: 'read', site: siteOf(direct) };
    const page = typeof args.cursor === 'number' ? pages.get(args.cursor) : [...pages.values()].reverse().find((item) => item.kind === 'search');
    const entry = page?.kind === 'search' ? page.entries.find((item) => item.k === Number(args.id)) : undefined;
    return { kind: 'read', site: entry ? siteOf(entry.url) : null };
  };

  return {
    add,
    resolve,
    backs,
    describe,
    /** A new model call: its tool numbers start again from 0, while the sources and their numbers carry on */
    startCall: () => pages.clear(),
    sources,
    /** The cited sources as given to a later step, e.g. "[2] Title (site)" */
    list: () => sources.map((source) => `[${source.id}] ${source.title} (${source.domain})`).join('\n'),
    /** Whether a search or page read has finished */
    get browsed() {
      return pages.size > 0;
    },
    get searches() {
      return searches;
    },
  };
}

export type SourceBook = ReturnType<typeof createSourceBook>;

const MARK = /^【(\d+)†L(\d+)(?:-L(\d+))?】$/;
const SOURCES_HEADING = /^\s*(?:#{1,6}\s*)?(?:\*\*|__)?\s*(?:sources|references|citations|works cited)\s*:?\s*(?:\*\*|__)?\s*$/i;
const LIST_LINE = /^\s*(?:[-*+•]|\d+[.)])\s+/;
const ABBREVIATION = /^(?:[a-z]|[a-z]\.[a-z]|mr|mrs|ms|dr|st|jr|sr|vs|etc|e\.g|i\.e|no|inc|ltd|co|corp|approx|u\.s|u\.k|fig|vol|pp)$/i;

/** Where the first sentence or line of the text ends, or -1 when that can't be told yet */
function unitEnd(text: string, final: boolean) {
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n') return i + 1;
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;
    let j = i + 1;
    while (j < text.length && /["'”’)\]*_]/.test(text[j] ?? '')) j += 1;
    // citation marks right after the full stop belong to this sentence
    let k = j;
    for (;;) {
      while (k < text.length && (text[k] === ' ' || text[k] === '\t')) k += 1;
      if (text.startsWith('【', k)) {
        const close = text.indexOf('】', k);
        if (close < 0) return final ? text.length : -1;
        k = close + 1;
        continue;
      }
      break;
    }
    if (k >= text.length) return final ? text.length : -1;
    if (k === j && text[k] !== '\n') continue;
    if (text[k] === '\n') return k + 1;
    const word = (/(\S+)$/.exec(text.slice(0, i))?.[1] ?? '').replace(/^[^A-Za-z]+/, '');
    if (ABBREVIATION.test(word)) continue;
    if (!/[\p{Lu}\p{N}*_"“‘(\[`]/u.test(text[k] ?? '')) continue;
    return k;
  }
  return final ? text.length : -1;
}

/** The text of a sentence without its marks and Markdown, for comparing with a page */
const claimText = (text: string) => text.replace(/【[^】]*】/g, ' ').replace(/\[\d+\]/g, ' ').replace(/[*_`#>|]/g, ' ');

/** Cells of a table row, split on | that aren't escaped */
function cells(row: string) {
  return row.split(/(?<!\\)\|/);
}

/**
 * Turns an answer, as it streams in, into the text the app shows: checked [n] citations, sentences without backing
 * left out, and no Sources section of the model's own (the app lists the sources). `marks` reads Groq's 【…】 marks;
 * `numbers` checks [n] numbers that refer to sources already in the book.
 */
export function createCitationWriter(book: SourceBook, mode: 'marks' | 'numbers') {
  let pending = '';
  let lineStart = true;
  let fence: string | null = null;
  let skippingSources = false;
  let dropped = 0;

  /** Replaces the citations in one piece of a sentence; reports whether it had any and whether any held */
  const cite = (text: string, claim: Set<string>) => {
    let had = false;
    let held = false;
    let out = text;
    if (mode === 'marks') {
      // the model's own bracketed numbers would look like citations in the app
      out = out.replace(/\[(\d+)\]/g, '\\[$1\\]');
      out = out.replace(/[ \t]*【[^】]*】/g, (whole) => {
        const match = MARK.exec(whole.trim());
        if (!match) return '';
        had = true;
        const start = Number(match[2]);
        const ids = book.resolve(Number(match[1]), start, Number(match[3] ?? match[2]), claim);
        if (!ids.length) return '';
        held = true;
        return ids.map((id) => `[${id}]`).join('');
      });
    } else {
      // the model may write its own kind of mark for a note's source number: "【4】" or "【4†…】" means [4]; any other kind
      // names nothing here and goes
      out = out.replace(/【\s*(\d{1,2})\s*(?:†[^】]*)?】/g, '[$1]');
      out = out.replace(/[ \t]*【[^】]*】/g, '');
      // numbers outside inline code only
      out = out
        .split(/(`[^`]*`)/)
        .map((part) =>
          part.startsWith('`')
            ? part
            : part.replace(/[ \t]*\[(\d+)\]/g, (whole, number: string) => {
                had = true;
                if (!book.backs(Number(number), claim)) return '';
                held = true;
                return `[${Number(number)}]`;
              }),
        )
        .join('');
    }
    // [1][2][1] → [1][2]
    out = out.replace(/(?:\[\d+\])+/g, (run) => [...new Set(run.match(/\[\d+\]/g) ?? [])].join(''));
    return { out, had, held };
  };

  const processRow = (row: string) => {
    let had = false;
    let held = false;
    const out = cells(row)
      .map((cell) => {
        if (!/【|\[\d+\]/.test(cell)) return cell;
        const result = cite(cell, keywords(claimText(cell)));
        had ||= result.had;
        held ||= result.held;
        return result.out;
      })
      .join('|');
    if (had && !held) {
      dropped += 1;
      return '';
    }
    return out;
  };

  const processUnit = (unit: string, atLineStart: boolean) => {
    if (mode === 'marks' ? !unit.includes('【') && !/\[\d+\]/.test(unit) : !/\[\d+\]|【/.test(unit)) return unit;
    const { out, had, held } = cite(unit, keywords(claimText(unit)));
    if (!had || held) return out;
    dropped += 1;
    const newline = unit.endsWith('\n') ? '\n' : '';
    if (atLineStart && newline) return '';
    // keep a list or quote marker so the rest of the line stays what it was
    const prefix = atLineStart ? (/^\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)?/.exec(unit)?.[0] ?? '') : '';
    return prefix + newline;
  };

  const drain = (final: boolean) => {
    let out = '';
    while (pending) {
      if (lineStart) {
        const newline = pending.indexOf('\n');
        const complete = newline >= 0 || final;
        const line = newline >= 0 ? pending.slice(0, newline + 1) : pending;
        const opener = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
        if (fence || opener || skippingSources || /^\s*\|/.test(line)) {
          if (!complete) break;
          pending = pending.slice(line.length);
          lineStart = true;
          if (fence) {
            if (opener && opener[0] === fence[0] && opener.length >= fence.length) fence = null;
            out += line;
          } else if (opener) {
            fence = opener;
            out += line;
          } else if (skippingSources && (!line.trim() || LIST_LINE.test(line) || /^\s{2,}\S/.test(line))) {
            // still the model's own list of sources
          } else if (skippingSources) {
            skippingSources = false;
            pending = line + pending;
          } else out += processRow(line);
          continue;
        }
      }
      const end = unitEnd(pending, final);
      if (end < 0) break;
      const unit = pending.slice(0, end);
      pending = pending.slice(end);
      if (lineStart && unit.endsWith('\n') && SOURCES_HEADING.test(unit)) {
        skippingSources = true;
        lineStart = true;
        continue;
      }
      out += processUnit(unit, lineStart);
      lineStart = unit.endsWith('\n');
    }
    return out;
  };

  return {
    push(text: string) {
      pending += text;
      return drain(false);
    },
    flush() {
      const out = drain(true);
      pending = '';
      return out.replace(/【[^】]*$/, '');
    },
    /** How many sentences were left out because no page backed them */
    get dropped() {
      return dropped;
    },
  };
}

/** A short note under an answer when sentences were left out */
export function droppedNote(count: number) {
  if (!count) return '';
  return count === 1
    ? '\n\n_Jarvis left out one statement it couldn’t match to the pages it read._'
    : `\n\n_Jarvis left out ${count} statements it couldn’t match to the pages it read._`;
}
