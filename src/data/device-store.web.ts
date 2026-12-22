/**
 * Web version of device-store.ts: the browser's own localStorage. Kept in
 * memory instead during the server render (there is no window), and when the
 * browser blocks or fills up site storage, so the app still opens.
 */
const memory = new Map<string, string>();

function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : (window.localStorage ?? undefined);
  } catch {
    return undefined; // Just reading window.localStorage throws when site data is blocked.
  }
}

export const deviceStore: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
  getItem: (k) => {
    try {
      return memory.get(k) ?? storage()?.getItem(k) ?? null;
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      const s = storage();
      if (!s) return void memory.set(k, v);
      s.setItem(k, v);
      memory.delete(k);
    } catch {
      memory.set(k, v);
    }
  },
  removeItem: (k) => {
    memory.delete(k);
    try {
      storage()?.removeItem(k);
    } catch {
      // Blocked: nothing was saved there.
    }
  },
};
