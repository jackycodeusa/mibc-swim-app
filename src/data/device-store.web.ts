/**
 * Web version of device-store.ts: the browser's own localStorage. During the
 * server render there is no window, so nothing is stored there.
 */
const memory = new Map<string, string>();
const fallback = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
};

export const deviceStore: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> =
  typeof window !== 'undefined' && window.localStorage ? window.localStorage : fallback;
