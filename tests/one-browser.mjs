/**
 * A browser that more than one person uses, and Jarvis's server as far as chats and projects go: it keeps each person's
 * apart. As in a browser, a request has the cookie of whoever is signed in when it goes out. Import app-code.mjs first.
 */
import { settle } from './app-hook.mjs';
import { storage } from './device-storage.mjs';
import { signedInAs } from './signed-in.mjs';

const { ApiError } = await import('@/lib/api');

/** A chat or project as the server has it; its id is its title */
const saved = (id) => ({
  id,
  title: id,
  name: id,
  instructions: '',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  projectId: null,
  messages: [{ role: 'user', content: id }],
});

/** A new browser. `people` says what each person's account has: { ana: ['Rome'], ben: [] } */
export function browser(people) {
  const accounts = Object.fromEntries(Object.entries(people).map(([person, ids]) => [person, new Map(ids.map((id) => [id, saved(id)]))]));
  let cookie = null;
  storage.empty();
  storage.room = Infinity;
  signedInAs(null);

  const server = {
    online: true,
    /** Every request so far: "GET", "PUT Rome" */
    log: [],
    /** Set to hold requests up: (method, id) => a promise to wait for. A list has been read by then: its answer is late */
    hold: null,
  };
  globalThis.jarvis = async (path, { method = 'GET', owner, json, signal } = {}) => {
    const who = cookie;
    const id = path.split('/')[3];
    server.log.push(id ? `${method} ${id}` : method);
    const list = who && [...accounts[who].values()];
    await new Promise((resolve, reject) => {
      const lost = () => reject(new ApiError('Jarvis could not reach its server.', 0));
      if (!server.online) lost();
      signal?.addEventListener('abort', lost);
      Promise.resolve(server.hold?.(method, id)).then(resolve);
    });
    if (!who) throw new ApiError('Your session has ended.', 401);
    if (owner && owner !== who) throw new ApiError('You’re signed in with another account now.', 409);
    if (method === 'GET') return Response.json(list);
    const mine = accounts[who];
    if (method === 'PUT') mine.set(id, { ...saved(id), ...json });
    else if (id) mine.delete(id);
    else mine.clear();
    return Response.json({});
  };

  return {
    server,
    /** What someone's account has */
    account: (person) => [...accounts[person].keys()],
    /** Signs in, or logs out (null) */
    async signIn(person) {
      cookie = person;
      signedInAs(person);
      await settle();
    },
    /** Signs in in another tab: this one hasn't noticed yet */
    signInElsewhere(person) {
      cookie = person;
    },
  };
}
