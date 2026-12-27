/**
 * Remembers single rows by id. Asking for many ids asks the server only for
 * the ones not known yet, and everything asked for in the same moment goes
 * out together, so fifty boxes that each show a name make one request.
 */
export interface IdStore<T> {
  /** The rows with these ids, in this order. Ids that don't exist (or aren't theirs to see) are left out. */
  get(ids: readonly string[]): Promise<T[]>;
  /** The row if it's here already. */
  known(id: string): T | undefined;
  /** Remember a newer version of a row. */
  put(row: T): void;
  /** Forget one row, or all of them. */
  drop(id: string): void;
  clear(): void;
}

/** Longest a row is kept without hearing of a change. */
const MAX_AGE = 600_000;

export function createIdStore<T extends { id: string }>(load: (ids: string[]) => Promise<T[]>, atOnce: number, now: () => number = Date.now): IdStore<T> {
  interface Entry {
    promise: Promise<T | undefined>;
    at: number;
    row?: T;
  }
  const entries = new Map<string, Entry>();
  let waiting: { id: string; done: (row: T | undefined) => void; failed: (error: unknown) => void }[] = [];

  function send() {
    const all = waiting;
    waiting = [];
    for (let i = 0; i < all.length; i += atOnce) {
      const part = all.slice(i, i + atOnce);
      load(part.map((w) => w.id)).then(
        (rows) => {
          const byId = new Map(rows.map((r) => [r.id, r]));
          part.forEach((w) => w.done(byId.get(w.id)));
        },
        (error) => part.forEach((w) => w.failed(error)),
      );
    }
  }

  function one(id: string) {
    const kept = entries.get(id);
    if (kept && now() - kept.at < MAX_AGE) return kept.promise;
    const promise = new Promise<T | undefined>((done, failed) => {
      if (!waiting.length) setTimeout(send, 0);
      waiting.push({ id, done, failed });
    });
    const entry: Entry = { promise, at: now() };
    entries.set(id, entry);
    promise.then(
      (row) => {
        entry.row ??= row;
      },
      () => {
        // A failed read isn't remembered, so Retry really tries again.
        if (entries.get(id) === entry) entries.delete(id);
      },
    );
    return promise;
  }

  return {
    async get(ids) {
      const rows = await Promise.all([...new Set(ids)].map(one));
      return rows.filter((r): r is Awaited<T> => r !== undefined) as T[];
    },
    known: (id) => entries.get(id)?.row,
    put: (row) => void entries.set(row.id, { promise: Promise.resolve(row), at: now(), row }),
    drop: (id) => void entries.delete(id),
    clear: () => entries.clear(),
  };
}
