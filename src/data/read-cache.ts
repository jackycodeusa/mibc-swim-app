/**
 * Remembers what was read from the database until something it came from changes.
 *
 * Every screen, the sidebar badges and the calendar load their own data, so one
 * page asks for the same list several times, and every change anywhere used to
 * make all of them ask again. With 200 people in the app, one booking became
 * thousands of requests. Now a list is asked for once, shared, and only asked
 * for again when one of its tables changed.
 */
export interface ReadCache {
  /**
   * The remembered answer for `key`, or the answer of `load`. `tables` are the
   * tables it depends on; `maxAge` (ms) is how long it may be reused at most.
   */
  read<T>(key: string, tables: readonly string[], maxAge: number, load: () => Promise<T>): Promise<T>;
  /** Rows changed in these tables: forget every answer that used one of them. */
  changed(tables: Iterable<string>): void;
  /** Forget the answers of one kind of read (keys starting with `name:`), e.g. a stand-in given while the server had a problem. */
  forget(name: string): void;
  /** Forget everything (someone saved something, signed in or signed out). */
  clear(): void;
}

interface Entry {
  promise: Promise<unknown>;
  tables: readonly string[];
  at: number;
}

export function createReadCache(now: () => number = Date.now): ReadCache {
  const entries = new Map<string, Entry>();
  return {
    read<T>(key: string, tables: readonly string[], maxAge: number, load: () => Promise<T>) {
      const known = entries.get(key);
      if (known && now() - known.at < maxAge) return known.promise as Promise<T>;
      const entry: Entry = { promise: load(), tables, at: now() };
      entries.set(key, entry);
      // A failed read isn't remembered, so Retry really tries again.
      entry.promise.catch(() => {
        if (entries.get(key) === entry) entries.delete(key);
      });
      return entry.promise as Promise<T>;
    },
    changed(tables) {
      // A read still on its way is forgotten too: it may have missed the change.
      const hit = new Set(tables);
      for (const [key, entry] of entries) {
        if (entry.tables.some((t) => hit.has(t))) entries.delete(key);
      }
    },
    forget(name) {
      for (const key of entries.keys()) if (key.startsWith(`${name}:`)) entries.delete(key);
    },
    clear: () => entries.clear(),
  };
}
