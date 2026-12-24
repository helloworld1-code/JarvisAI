import { createHash, randomUUID } from 'node:crypto';

import { Prisma, type ChatConversation, type ChatMessage } from '../generated/prisma/client.js';
import { prisma } from './prisma.js';

/**
 * Saves a chat without losing messages. An app sends the whole chat as far as that device knows it, so a device that
 * hasn't caught up with your other one sends an older copy. Apps only ever add messages or fill in an answer; when a
 * save would remove something, it comes from such a copy, and:
 *  - if it has nothing new (you renamed the chat, or the save arrived late), the messages it doesn't know about stay;
 *  - if both have new messages, the stored ones are kept as a chat of their own, "Trip (other copy)".
 * A finished research answer also stays when a device that doesn't have it yet, or lost it, saves the chat.
 */
/** Without a title, the chat keeps the title and project it has */
type Details = Pick<ChatConversation, 'mode' | 'createdAt' | 'updatedAt'> & Partial<Pick<ChatConversation, 'title' | 'projectId'>>;
type Turn = { role: string; content: string; attachments?: { name: string }[]; sources?: unknown; run?: { id: string; status: string; seq: number }; work?: unknown };
type StoredChat = ChatConversation & { messages: ChatMessage[] };

const COPY = ' (other copy)';
const withMessages = { messages: { orderBy: { position: 'asc' } } } as const;

/** False when the chat belongs to someone else, or is new and has no title (nothing is changed then) */
export async function saveChat(userId: string, id: string, details: Details, turns: Turn[]) {
  return prisma.$transaction(
    async (tx) => {
      await oneAtATime(tx, id);
      const chat = await tx.chatConversation.findUnique({ where: { id }, include: withMessages });
      if (chat && chat.userId !== userId) return false;
      const title = details.title ?? chat?.title;
      if (title === undefined) return false;
      const stored = chat?.messages ?? [];
      const shared = sharedTurns(stored, turns);
      const before = stored.slice(0, shared); // the turns both have, as they are stored now
      const parted = shared < stored.length && shared < turns.length;
      if (chat && parted) await keepApart(tx, chat, shared);

      // A device fetches a chat that is newer than its own version of it. So the chat becomes newer than the version just
      // sent if that lacks something (messages, or the end of a research answer), and newer than the stored one, which
      // the other devices have, if this save brings something: the clock behind it may be slow, or it was sent late.
      const lacks = parted || stored.length > turns.length || before.some((turn, position) => hasMore(turn, turns[position]!));
      const brings = parted || turns.length > stored.length || before.some((turn, position) => hasMore(turns[position]!, turn));
      const updatedAt = chat ? latest(plus(details.updatedAt, lacks), plus(chat.updatedAt, brings)) : details.updatedAt;
      await tx.chatConversation.upsert({
        where: { id },
        create: { id, userId, ...details, title },
        update: { ...details, updatedAt },
      });
      await tx.chatMessage.deleteMany({ where: { conversationId: id, userId, ...(parted ? {} : { position: { lt: turns.length } }) } });
      await tx.chatMessage.createMany({ data: turns.map((turn, position) => row(id, userId, position, turn, before[position])) });
      return true;
    },
    // the free database can be slow right after it wakes up
    { maxWait: 10_000, timeout: 20_000 },
  );
}

/** One save of a chat at a time, so devices that save in the same instant can't miss each other's messages */
const oneAtATime = (tx: Prisma.TransactionClient, id: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`;

const latest = (first: Date, second: Date) => (first > second ? first : second);
/** A moment later, if it has to be */
const plus = (time: Date, later: boolean) => new Date(time.getTime() + (later ? 1 : 0));

/** How many turns two copies of a chat share from the start, before one ends or they go separate ways */
function sharedTurns(first: ChatMessage[], second: (Turn | ChatMessage)[]) {
  const length = Math.min(first.length, second.length);
  for (let position = 0; position < length; position++) {
    if (!sameTurn(first[position]!, second[position]!)) return position;
  }
  return length;
}

function sameTurn(first: Turn | ChatMessage, second: Turn | ChatMessage) {
  if (first.role !== second.role) return false;
  // a research run fills its answer in later, and two runs are two answers, also while both are still empty
  const [run, other] = [runId(first), runId(second)];
  if (run && other) return run === other;
  return sameText(first.content, second.content) && sameText(fileNames(first), fileNames(second));
}

/** True if the first of two versions of a turn has more of its research than the second: it's further, or followed longer */
function hasMore(first: Turn | ChatMessage, second: Turn | ChatMessage) {
  const run = runId(first);
  if (!run || run !== runId(second)) return false;
  const further = progress(first) - progress(second);
  return further > 0 || (further === 0 && lastEvent(first) > lastEvent(second));
}

/** Finished comes before stopped or failed: a device says so when it can't find a run (they are deleted after a day) */
function progress(turn: Turn | ChatMessage) {
  const { status } = turn.run as { status?: string };
  if (status === 'running') return turn.content ? 1 : 0;
  return status === 'done' ? 3 : 2;
}

const runId = (turn: Turn | ChatMessage) => (turn.run as { id?: string } | null | undefined)?.id;
const lastEvent = (turn: Turn | ChatMessage) => (turn.run as { seq?: number }).seq ?? 0;
const fileNames = (turn: Turn | ChatMessage) => ((turn.attachments ?? []) as { name: string }[]).map((file) => file.name).join('\n');
/** Compared as the database keeps them: half an emoji (a message cut at the length limit) is stored as "�" */
const sameText = (first: string, second: string) => first === second || Buffer.from(first).equals(Buffer.from(second));

/**
 * Keeps a chat's stored messages as a chat of their own. The place where two copies part always gives the same ids, so
 * going back and forth between two devices makes one extra chat for each, not one per message.
 */
async function keepApart(tx: Prisma.TransactionClient, chat: StoredChat, shared: number) {
  const { userId, createdAt, updatedAt, projectId, mode } = chat;
  for (let attempt = 0; ; attempt++) {
    const id = attempt < 20 ? copyId(chat.id, shared, chat.messages[shared]!, attempt) : randomUUID();
    await oneAtATime(tx, id);
    const copy = await tx.chatConversation.findFirst({ where: { id, userId }, include: withMessages });
    const had = copy?.messages ?? [];
    const known = sharedTurns(had, chat.messages);
    // you went on in that chat: it stays as it is, and these messages go to the next one
    if (known < had.length && known < chat.messages.length) continue;

    // the longer version, with the research answers that only the other one has
    const [longer, shorter] = had.length < chat.messages.length ? [chat.messages, had] : [had, chat.messages];
    const kept = longer.map((turn, position) => {
      const other = shorter[position];
      return other && hasMore(other, turn) ? other : turn;
    });
    if (kept.every((turn, position) => turn === had[position])) return; // it has them all already

    const title = chat.title.endsWith(COPY) ? chat.title : `${chat.title.slice(0, 200 - COPY.length)}${COPY}`;
    if (copy) await tx.chatConversation.update({ where: { id }, data: { updatedAt: latest(plus(copy.updatedAt, true), updatedAt) } });
    else await tx.chatConversation.create({ data: { id, userId, title, mode, projectId, createdAt, updatedAt } });
    await tx.chatMessage.deleteMany({ where: { conversationId: id, userId } });
    await tx.chatMessage.createMany({ data: kept.map((turn, position) => row(id, userId, position, turn)) });
    return;
  }
}

function copyId(chatId: string, shared: number, turn: ChatMessage, attempt: number) {
  // a research answer is filled in later, so its run stands for it
  const hex = createHash('sha256').update(JSON.stringify([chatId, shared, turn.role, runId(turn) ?? turn.content, attempt])).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** A turn as it's stored; `previous` is the same turn as it was stored before, if it was */
function row(conversationId: string, userId: string, position: number, turn: Turn | ChatMessage, previous?: ChatMessage): Prisma.ChatMessageCreateManyInput {
  const { content, sources, run } = previous && hasMore(previous, turn) ? previous : turn;
  // An older app saves messages without their sources, research run or work: an answer it didn't change keeps what it had
  return {
    conversationId,
    position,
    userId,
    role: turn.role,
    content,
    attachments: json(turn.attachments),
    sources: json(sources ?? previous?.sources),
    run: json(run ?? previous?.run),
    work: json(turn.work ?? previous?.work),
  };
}

/** A value for a JSON column; nothing (or an empty list) is stored as an empty column */
const json = (value: unknown) =>
  value && typeof value === 'object' && !(Array.isArray(value) && !value.length) ? (value as Prisma.InputJsonValue) : Prisma.DbNull;
