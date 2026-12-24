import { fetch as streamingFetch } from 'expo/fetch';
import { Platform } from 'react-native';

import { apiJson, errorMessage, sessionHeaders } from '@/lib/api';
import { API_URL } from '@/lib/api-url';
import type { CodeWork } from '@/lib/code/task';
import { applyRunEvent, mergeSources, readRunEvent } from '@/lib/research-run';
import { isWaking, waitToWake, wakeUp } from '@/lib/waking';

/** A web page an answer cites, numbered as in its text ([1], [2]…). The server checked each citation against the page. */
export type CitedSource = { id: number; title: string; publisher: string; domain: string; url: string; faviconUrl: string | null };

export type RunStepStatus = 'queued' | 'active' | 'done' | 'failed' | 'blocked' | 'cancelled';

/** A research run behind an answer: its plan, shown as a checklist, and the update written after each step */
export type ResearchRun = {
  id: string;
  status: 'running' | 'done' | 'failed' | 'stopped';
  steps: { id: string; title: string; status: RunStepStatus; reason?: string }[];
  updates: { id: string; stepId: string; text: string }[];
  /** the last of the run's events applied here, so it can be picked up again without repeats */
  seq: number;
};

export type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
  /** what the model thought before answering, and for how long (shown above the reply; not saved to history) */
  thinking?: string;
  thoughtMs?: number;
  /** the web pages the reply cites, numbered as in its text */
  sources?: CitedSource[];
  /** the research run behind the reply, if it was one */
  run?: ResearchRun;
  /** what Jarvis Code did in your project folder for this reply: files it read, changes it made or asked about */
  work?: CodeWork;
};

export type ChatAttachment =
  | { kind: 'image'; name: string; mimeType: 'image/jpeg'; uri: string; base64: string }
  | { kind: 'text'; name: string; mimeType: string; text: string };

type ChatFunctionResponse = {
  reply?: unknown;
  error?: unknown;
  model?: unknown;
  fellBack?: unknown;
  fallbackReason?: unknown;
  sources?: unknown;
};

/** A reply and the free model that wrote it (`fellBack`: the chosen model was unavailable, so Auto answered) */
export type JarvisReply = {
  reply: string;
  model: string | null;
  fellBack: boolean;
  fallbackReason: string | null;
  /** the web pages the reply cites, numbered as in its text */
  sources: CitedSource[];
};

type ChatOptions = {
  instructions?: string;
  model?: string;
  mode?: 'chat' | 'code';
  /** a request with several things to look up may run as research steps shown as a checklist (not in temporary chats) */
  runs?: boolean;
};

/** What the chat endpoint receives: the messages (photos and text files included) and the chosen options */
function chatBody(messages: ChatTurn[], options: ChatOptions, stream: boolean) {
  const instructions = options.instructions?.trim();
  return {
    ...(stream ? { stream: true } : {}),
    // this app shows checked citations: [n] in the text, and the pages under a Sources button
    citations: true,
    ...(stream && options.runs ? { runs: true } : {}),
    ...(instructions ? { instructions } : {}),
    ...(options.model ? { model: options.model } : {}),
    // Jarvis Code answers with programming instructions
    ...(options.mode === 'code' ? { mode: 'code' } : {}),
    messages: messages.map((turn) => {
      const cited = turn.role === 'assistant' && !!turn.sources?.length;
      return {
        role: turn.role,
        // an earlier answer's citation numbers mean nothing to the model; that it cited the web lets a follow-up look things up too
        content: cited ? turn.content.replace(/\[\d{1,2}\]/g, '') : turn.content,
        ...(cited ? { cited: true } : {}),
        ...(turn.attachments?.length
          ? {
              attachments: turn.attachments.map((attachment) =>
                attachment.kind === 'image'
                  ? { kind: attachment.kind, name: attachment.name, mimeType: attachment.mimeType, base64: attachment.base64 }
                  : { kind: attachment.kind, name: attachment.name, mimeType: attachment.mimeType, text: attachment.text },
              ),
            }
          : {}),
      };
    }),
  };
}

export async function requestJarvisReply(messages: ChatTurn[], options: ChatOptions = {}): Promise<JarvisReply> {
  const data = await apiJson<ChatFunctionResponse>('/api/chat', { method: 'POST', json: chatBody(messages, options, false) });
  if (typeof data?.error === 'string') {
    throw new Error(data.error);
  }
  if (typeof data?.reply !== 'string' || !data.reply.trim()) {
    throw new Error('Jarvis did not receive a text response. Please try again.');
  }
  return {
    reply: data.reply.trim(),
    model: typeof data.model === 'string' ? data.model : null,
    fellBack: data.fellBack === true,
    fallbackReason: typeof data.fallbackReason === 'string' ? data.fallbackReason : null,
    sources: mergeSources([], data.sources),
  };
}

/** What a streamed reply has so far */
export type ReplyProgress = {
  /** the model's thinking */
  thinking: string;
  /** the answer written up to now */
  answer: string;
  /** what it's doing at this moment while it looks things up ("Searching the web for …", "Reading who.int"), if anything */
  activity: string | null;
  /** the pages cited so far */
  sources: CitedSource[];
  /** the research run, when the request runs as steps */
  run: ResearchRun | null;
};

const DROPPED = 'The connection to Jarvis dropped. Please try again.';
const emptyProgress = (): ReplyProgress => ({ thinking: '', answer: '', activity: null, sources: [], run: null });

/** Thrown when you stop a reply; carries what was thought and written before you stopped it */
export class ReplyStoppedError extends Error {
  readonly partial: ReplyProgress;
  constructor(partial: ReplyProgress) {
    super('Stopped');
    this.name = 'ReplyStoppedError';
    this.partial = partial;
  }
}

/** Thrown when a reply broke off after part of it was written; carries that part, and the message says what happened */
export class ReplyCutOffError extends Error {
  readonly partial: ReplyProgress;
  constructor(message: string, partial: ReplyProgress) {
    super(message);
    this.name = 'ReplyCutOffError';
    this.partial = partial;
  }
}

/**
 * Thrown when the connection drops during a research run. The run carries on on the server; the app picks it up
 * with catchUpRun (see research-run.ts).
 */
export class RunDetachedError extends Error {
  readonly run: ResearchRun;
  readonly sources: CitedSource[];
  constructor(run: ResearchRun, sources: CitedSource[]) {
    super('The connection dropped while Jarvis was researching.');
    this.name = 'RunDetachedError';
    this.run = run;
    this.sources = sources;
  }
}

/**
 * Like requestJarvisReply, but the chat function sends the model's thinking and answer as they are written;
 * `onProgress` gets the text so far (at most about ten times a second). Resolves with the finished reply and the
 * whole thinking.
 */
export async function streamJarvisReply(
  messages: ChatTurn[],
  options: ChatOptions & { signal?: AbortSignal },
  onProgress: (progress: ReplyProgress) => void,
): Promise<JarvisReply & { thinking: string; run: ResearchRun | null }> {
  let response: Awaited<ReturnType<typeof streamingFetch>>;
  for (let attempt = 1; ; attempt++) {
    try {
      response = await streamingFetch(`${API_URL}/api/chat`, {
        method: 'POST',
        signal: options.signal,
        // the web sends the session cookie; phones attach the one kept in secure storage
        credentials: Platform.OS === 'web' ? 'include' : 'omit',
        headers: { ...(await sessionHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify(chatBody(messages, options, true)),
      });
    } catch {
      if (options.signal?.aborted) throw new ReplyStoppedError(emptyProgress());
      throw new Error('Jarvis could not reach its AI service. Check your connection and try again.');
    }
    if (response.ok && response.body) break;
    // errors before the stream starts come back as ordinary JSON
    const body = await response.json().catch(() => null);
    if (!isWaking(response.status, body) || attempt >= wakeUp.tries) throw new Error(errorMessage(body, response.status));
    onProgress({ ...emptyProgress(), activity: 'Jarvis is waking up' });
    await waitToWake(options.signal);
    if (options.signal?.aborted) throw new ReplyStoppedError(emptyProgress());
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let thinking = '';
  let answer = '';
  let activity: string | null = null;
  let sources: CitedSource[] = [];
  let run: ResearchRun | null = null;
  let finished: { model: string | null; fellBack: boolean; fallbackReason: string | null } | null = null;
  let failure: string | null = null;
  let lastReport = 0;
  let trailing: ReturnType<typeof setTimeout> | null = null;
  const send = () => {
    lastReport = Date.now();
    onProgress({ thinking, answer, activity, sources, run });
  };
  // at most about ten times a second; a change inside that time still shows a moment later, so the last state before
  // a pause (such as "Searching the web…" while a search runs) is never lost
  const report = (force = false) => {
    if (trailing) clearTimeout(trailing);
    trailing = null;
    const wait = 100 - (Date.now() - lastReport);
    if (force || wait <= 0) send();
    else trailing = setTimeout(send, wait);
  };
  /** What to throw when the reply can't be finished: with what was written, if there is any */
  const brokeOff = (message: string) => (answer.trim() && !run ? new ReplyCutOffError(message, partial()) : new Error(message));
  const partial = (): ReplyProgress => ({ thinking: thinking.trim(), answer: answer.trim(), activity: null, sources, run });

  // a change to what it's doing, the sources or the research steps shows at once
  let urgent = false;
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<string>;
      try {
        chunk = await reader.read();
      } catch {
        // stopping cancels the request; hand back what had arrived
        if (options.signal?.aborted) throw new ReplyStoppedError(partial());
        // a research run carries on without the connection
        if (run?.status === 'running') throw new RunDetachedError(run, sources);
        // not the phone's or browser's own words for it ("The network connection was lost")
        throw brokeOff(DROPPED);
      }
      const { done, value } = chunk;
      if (options.signal?.aborted) throw new ReplyStoppedError(partial());
      if (done) break;
      buffer += value;
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        let event: {
          t?: string;
          v?: unknown;
          q?: unknown;
          site?: unknown;
          message?: unknown;
          model?: unknown;
          fellBack?: unknown;
          fallbackReason?: unknown;
        };
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        if (event.t === 'r' && typeof event.v === 'string') thinking += event.v;
        else if (event.t === 'c' && typeof event.v === 'string') {
          answer += event.v;
          activity = null;
        } else if (event.t === 's') {
          urgent = true;
          // only while it actually searches or reads a page
          const query = typeof event.q === 'string' ? event.q.trim().slice(0, 80) : '';
          activity =
            event.v === 'search'
              ? query
                ? `Searching the web for \u201c${query}\u201d`
                : 'Searching the web'
              : event.v === 'read' && typeof event.site === 'string'
                ? `Reading ${event.site.slice(0, 60)}`
                : null;
        } else if (event.t === 'src') sources = mergeSources(sources, [event.v]);
        else if (event.t === 'run') {
          urgent = true;
          const runEvent = readRunEvent(event.v);
          if (runEvent) {
            run = applyRunEvent(run, runEvent);
            if (runEvent.type === 'progress_message') sources = mergeSources(sources, runEvent.sources);
            if (runEvent.type === 'run_finished') {
              // the whole answer, as saved with the run
              answer = runEvent.content;
              sources = mergeSources(sources, runEvent.sources);
            }
          }
        } else if (event.t === 'error')
          failure = typeof event.message === 'string' ? event.message : 'Jarvis could not finish this reply. Try again.';
        else if (event.t === 'done') {
          finished = {
            model: typeof event.model === 'string' ? event.model : null,
            fellBack: event.fellBack === true,
            fallbackReason: typeof event.fallbackReason === 'string' ? event.fallbackReason : null,
          };
        }
      }
      report(urgent);
      urgent = false;
    }
  } finally {
    if (trailing) clearTimeout(trailing);
    trailing = null;
  }
  send();

  // the stream ended before the run did (the connection was cut): it carries on on the server
  if (run?.status === 'running') throw new RunDetachedError(run, sources);
  if (failure) throw brokeOff(failure);
  // without the last line, the connection was cut before the reply was finished
  if (!finished && answer.trim()) throw brokeOff(DROPPED);
  if (!finished || !answer.trim()) throw new Error('Jarvis did not receive a text response. Please try again.');
  // only the pages the finished answer (or a research update) actually cites
  const text = [answer, ...(run?.updates.map((update) => update.text) ?? [])].join('\n');
  const cited = sources.filter((source) => text.includes(`[${source.id}]`));
  return { reply: answer.trim(), thinking: thinking.trim(), ...finished, sources: cited, run };
}
