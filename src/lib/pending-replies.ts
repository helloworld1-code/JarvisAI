/**
 * Replies still on their way, kept by chat. You can leave a chat while Jarvis is answering in it and come back to the
 * reply being written (or to a change still waiting for Allow), Stop stops the reply in front of you and no other, and
 * a chat you delete isn't saved again when its reply ends.
 */
import type { ChatTurn } from './jarvis-chat';

/** The temporary chat: there is one at a time, it isn't saved, and leaving it stops its reply */
export const TEMPORARY_CHAT = 'temporary';

export type PendingReply = {
  /** the saved chat's id, or TEMPORARY_CHAT */
  readonly chat: string;
  /** the chat up to your message: the reply joins these, and they show again when you come back to the chat */
  messages: ChatTurn[];
  readonly controller: AbortController;
  /** its chat was deleted, or was the temporary one and you left it: nothing saves or shows this reply any more */
  dropped: boolean;
};

/** What a chat shows after your last message: its reply being written, or why there is none (and to which message) */
export type ReplyState<Live> =
  | { live: Live; failure?: undefined; question?: undefined }
  | { live?: undefined; failure: string; question: ChatTurn | undefined };
export type ReplyStates<Live> = Readonly<Record<string, ReplyState<Live>>>;

const fileNames = (turn: ChatTurn) => (turn.attachments ?? []).map((file) => file.name).join('\n');
const isSameMessage = (first: ChatTurn, second: ChatTurn) =>
  first.role === second.role && first.content === second.content && fileNames(first) === fileNames(second);

/** `onChange` gets what every chat shows, by chat, as a new object after each change */
export function createPendingReplies<Live>(onChange: (states: ReplyStates<Live>) => void) {
  const pending = new Map<string, PendingReply>();
  let states: ReplyStates<Live> = {};

  const show = (chat: string, state: ReplyState<Live> | null) => {
    const { [chat]: _, ...others } = states;
    states = state ? { ...others, [chat]: state } : others;
    onChange(states);
  };
  /** Takes a reply off the list; false if it had ended already, or its chat has a newer one */
  const end = (reply: PendingReply) => pending.get(reply.chat) === reply && pending.delete(reply.chat);

  /** The chat was deleted (or left, if it's the temporary one) */
  const drop = (chat: string) => {
    const reply = pending.get(chat);
    pending.delete(chat);
    if (states[chat]) show(chat, null);
    if (!reply) return;
    reply.dropped = true;
    reply.controller.abort();
  };

  return {
    /** Your message was sent: from now on its chat shows `live` */
    start(chat: string, messages: ChatTurn[], live: Live): PendingReply {
      const reply: PendingReply = { chat, messages, controller: new AbortController(), dropped: false };
      pending.set(chat, reply);
      show(chat, { live });
      return reply;
    },
    update(reply: PendingReply, live: Live) {
      if (pending.get(reply.chat) === reply) show(reply.chat, { live });
    },
    /** The reply ended: it's an ordinary message of its chat now, or was stopped */
    finish(reply: PendingReply) {
      if (end(reply)) show(reply.chat, null);
    },
    /** No reply came: its chat says why until you ask again */
    fail(reply: PendingReply, failure: string) {
      if (end(reply)) show(reply.chat, { failure, question: reply.messages.at(-1) });
    },
    /**
     * The messages of a chat you open: the saved ones, or those that the reply on its way will join. If the reply to
     * the last one failed, that message has its files again, for Retry: the saved copy keeps only their names.
     */
    reopen(chat: string | null, saved: ChatTurn[]): ChatTurn[] {
      if (chat === null) return saved;
      const reply = pending.get(chat);
      if (reply) return reply.messages;
      const question = states[chat]?.question;
      const last = saved.at(-1);
      return question && last && isSameMessage(last, question) ? [...saved.slice(0, -1), question] : saved;
    },
    /** The reply still on its way in this chat, or null */
    of(chat: string | null): PendingReply | null {
      return (chat !== null && pending.get(chat)) || null;
    },
    /** An earlier message of the chat changed (you pressed Undo under it): the reply on its way joins the changed ones */
    amend(chat: string | null, change: (messages: ChatTurn[]) => ChatTurn[]) {
      const reply = chat !== null && pending.get(chat);
      if (reply) reply.messages = change(reply.messages);
    },
    /** The Stop button: the reply ends with what was written so far */
    stop(chat: string | null) {
      if (chat !== null) pending.get(chat)?.controller.abort();
    },
    drop,
    /** Every saved chat was deleted */
    dropSaved() {
      for (const chat of Object.keys(states)) if (chat !== TEMPORARY_CHAT) drop(chat);
    },
    /** You logged out, or someone else signed in */
    dropAll() {
      Object.keys(states).forEach(drop);
    },
  };
}
