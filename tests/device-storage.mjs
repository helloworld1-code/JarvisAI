// In place of the device's storage in the tests
const kept = new Map();

/** `room` is how many characters fit (a browser keeps about 5 MB per site) */
export const storage = { room: Infinity, empty: () => kept.clear() };

export default {
  getItem: async (key) => kept.get(key) ?? null,
  setItem: async (key, value) => {
    if (value.length > storage.room) throw new Error('The storage is full.');
    kept.set(key, value);
  },
};
