import { ApiError, apiJson } from '@/lib/api';
import type { ChatTurn, CitedSource, ResearchRun, RunStepStatus } from '@/lib/jarvis-chat';

/**
 * Research runs, on the app's side. The server sends a run's events in order, each numbered (seq): in the reply
 * stream while it's open, and from GET /api/chat/runs/:id?after=N to pick a run up again after a refresh or a dropped
 * connection. Applying an event twice changes nothing, so a run is rebuilt the same way however its events arrive.
 */

export type RunEvent = { seq: number } & (
  | { type: 'plan_created'; runId: string; steps: { id: string; title: string }[] }
  | { type: 'step_started'; stepId: string }
  | { type: 'step_completed'; stepId: string }
  | { type: 'progress_message'; id: string; stepId: string; text: string; sources: CitedSource[] }
  | { type: 'step_failed'; stepId: string; reason: string }
  | { type: 'answer_started' }
  | { type: 'run_finished'; status: 'done' | 'failed' | 'stopped'; content: string; sources: CitedSource[] }
);

const WEB_PAGE = /^https?:\/\/[^\s]+$/i;
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');

/** A source as the server describes it, or null if it isn't one (only web pages, http or https) */
function readSource(value: unknown): CitedSource | null {
  const item = value as Partial<Record<keyof CitedSource, unknown>> | null;
  if (!item || typeof item !== 'object') return null;
  const id = item.id;
  const url = text(item.url, 2_100);
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 50 || !WEB_PAGE.test(url)) return null;
  const domain = text(item.domain, 253) || url.replace(/^https?:\/\/(?:www\.)?([^/:?#]+).*$/i, '$1');
  const favicon = text(item.faviconUrl, 2_100);
  return {
    id,
    url,
    domain,
    title: text(item.title, 300).trim() || domain,
    publisher: text(item.publisher, 253).trim() || domain,
    faviconUrl: WEB_PAGE.test(favicon) ? favicon : null,
  };
}

/** Sources by number, each once, in number order (a step's sources and the final list overlap) */
export function mergeSources(current: CitedSource[], more: unknown): CitedSource[] {
  if (!Array.isArray(more) || !more.length) return current;
  const byId = new Map(current.map((source) => [source.id, source]));
  for (const value of more) {
    const source = readSource(value);
    if (source && !byId.has(source.id)) byId.set(source.id, source);
  }
  return byId.size === current.length ? current : [...byId.values()].sort((a, b) => a.id - b.id).slice(0, 20);
}

const EVENT_TYPES = new Set(['plan_created', 'step_started', 'step_completed', 'progress_message', 'step_failed', 'answer_started', 'run_finished']);

/** One run event from the server, or null if it isn't one */
export function readRunEvent(value: unknown): RunEvent | null {
  const event = value as { seq?: unknown; type?: unknown } | null;
  if (!event || typeof event !== 'object' || typeof event.seq !== 'number' || typeof event.type !== 'string') return null;
  return EVENT_TYPES.has(event.type) ? (event as RunEvent) : null;
}

/** The run with one more event applied (an event it already has changes nothing) */
export function applyRunEvent(run: ResearchRun | null, event: RunEvent): ResearchRun | null {
  if (event.type === 'plan_created') {
    if (run && run.seq >= event.seq) return run;
    const steps = Array.isArray(event.steps) ? event.steps : [];
    return {
      id: text(event.runId, 80),
      status: 'running',
      steps: steps.slice(0, 10).map((step) => ({ id: text(step.id, 80), title: text(step.title, 200), status: 'queued' })),
      updates: [],
      seq: event.seq,
    };
  }
  if (!run || event.seq <= run.seq) return run;
  const mark = (stepId: string, status: RunStepStatus, reason?: string) =>
    run.steps.map((step) => (step.id === stepId ? { ...step, status, ...(reason ? { reason: reason.slice(0, 300) } : {}) } : step));
  switch (event.type) {
    case 'step_started':
      return { ...run, steps: mark(event.stepId, 'active'), seq: event.seq };
    case 'step_completed':
      return { ...run, steps: mark(event.stepId, 'done'), seq: event.seq };
    case 'step_failed':
      return { ...run, steps: mark(event.stepId, 'failed', text(event.reason, 300)), seq: event.seq };
    case 'progress_message':
      return {
        ...run,
        updates: run.updates.some((update) => update.id === event.id)
          ? run.updates
          : [...run.updates, { id: text(event.id, 80), stepId: text(event.stepId, 80), text: text(event.text, 8_000) }].slice(0, 20),
        seq: event.seq,
      };
    case 'run_finished':
      return { ...run, status: event.status, steps: settle(run.steps, event.status), seq: event.seq };
    default:
      return { ...run, seq: event.seq };
  }
}

/** Steps a finished run never got to: cancelled when it was stopped, otherwise blocked (or failed, if it was on one) */
function settle(steps: ResearchRun['steps'], status: ResearchRun['status']): ResearchRun['steps'] {
  return steps.map((step) =>
    step.status === 'queued' || step.status === 'active'
      ? { ...step, status: status === 'stopped' ? 'cancelled' : step.status === 'active' ? 'failed' : 'blocked' }
      : step,
  );
}

/** Asks the server to stop a run (closing the app doesn't stop it) */
export async function stopResearchRun(id: string) {
  await apiJson(`/api/chat/runs/${encodeURIComponent(id)}/stop`, { method: 'POST', json: {} });
}

/**
 * A reply whose research was still running (after a refresh or a dropped connection), brought up to date with the
 * events since the ones it has. A run the server no longer has, or that was cut off, ends as stopped.
 */
export async function catchUpRun(turn: ChatTurn): Promise<ChatTurn> {
  const run = turn.run;
  if (!run || run.status !== 'running') return turn;
  let answer: { status: ResearchRun['status']; events: unknown[] };
  try {
    answer = await apiJson(`/api/chat/runs/${encodeURIComponent(run.id)}?after=${run.seq}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return stopped(turn);
    throw error;
  }
  let next: ChatTurn = turn;
  for (const value of Array.isArray(answer?.events) ? answer.events : []) {
    const event = readRunEvent(value);
    if (!event || !next.run) continue;
    const updated = applyRunEvent(next.run, event);
    if (!updated || updated === next.run) continue;
    next = { ...next, run: updated };
    if (event.type === 'progress_message') next = { ...next, sources: mergeSources(next.sources ?? [], event.sources) };
    if (event.type === 'run_finished') {
      const content = text(event.content, 100_000);
      // only the pages the answer or an update actually cites
      const written = [content, ...(next.run?.updates.map((update) => update.text) ?? [])].join('\n');
      const cited = mergeSources(next.sources ?? [], event.sources).filter((source) => written.includes(`[${source.id}]`));
      next = { ...next, content, sources: cited };
    }
  }
  return next.run?.status === 'running' && answer?.status && answer.status !== 'running' ? stopped(next) : next;
}

/** A run that ended without telling the app (the server restarted, or the run is gone) */
function stopped(turn: ChatTurn): ChatTurn {
  if (!turn.run) return turn;
  const found = turn.run.updates.map((update) => `- ${update.text}`).join('\n');
  return {
    ...turn,
    run: { ...turn.run, status: 'stopped', steps: settle(turn.run.steps, 'stopped') },
    content:
      turn.content ||
      (found ? `This research stopped before it finished. What Jarvis found so far:\n\n${found}` : 'This research stopped before it finished.'),
  };
}
