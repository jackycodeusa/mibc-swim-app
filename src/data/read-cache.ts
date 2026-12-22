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
  /**
   * One row changed: correct the remembered answers of reads named `name` in
   * place, so nobody downloads the whole list again. `fix` gets the read's
   * arguments and its answer, and returns the new answer (the same one when
   * nothing is different). An answer still on its way is corrected when it
   * arrives. True when an answer changed.
   */
  update(name: string, fix: (args: unknown[], value: unknown) => unknown): boolean;
  /** Forget the answers of one kind of read (keys starting with `name:`), e.g. a stand-in given while the server had a problem. */
  forget(name: string): void;
  /** Forget everything (someone saved something, signed in or signed out). */
  clear(): void;
}

interface Entry {
  promise: Promise<unknown>;
  tables: readonly string[];
  at: number;
  /** Corrections that came in before the answer did. */
  fixes: ((value: unknown) => unknown)[];
  /** Set once the answer has arrived. */
  answer?: { value: unknown };
}

export function createReadCache(now: () => number = Date.now): ReadCache {
  const entries = new Map<string, Entry>();
  return {
    read<T>(key: string, tables: readonly string[], maxAge: number, load: () => Promise<T>) {
      const known = entries.get(key);
      if (known && now() - known.at < maxAge) return known.promise as Promise<T>;
      const fixes: Entry['fixes'] = [];
      const promise = load().then((value) => fixes.reduce((answer, fix) => fix(answer), value as unknown));
      const entry: Entry = { promise, tables, at: now(), fixes };
      entries.set(key, entry);
      // A failed read isn't remembered, so Retry really tries again.
      entry.promise.then(
        (value) => {
          entry.answer = { value };
        },
        () => {
          if (entries.get(key) === entry) entries.delete(key);
        },
      );
      return entry.promise as Promise<T>;
    },
    changed(tables) {
      // A read still on its way is forgotten too: it may have missed the change.
      const hit = new Set(tables);
      for (const [key, entry] of entries) {
        if (entry.tables.some((t) => hit.has(t))) entries.delete(key);
      }
    },
    update(name, fix) {
      let different = false;
      for (const [key, entry] of entries) {
        if (!key.startsWith(`${name}:`)) continue;
        const args = JSON.parse(key.slice(name.length + 1)) as unknown[];
        if (!entry.answer) {
          // Asking again instead would start the slow download over with every
          // booking: on a busy day it never finished.
          entry.fixes.push((value) => fix(args, value));
          continue;
        }
        const value = fix(args, entry.answer.value);
        if (value === entry.answer.value) continue;
        different = true;
        entries.set(key, { ...entry, promise: Promise.resolve(value), answer: { value } });
      }
      return different;
    },
    forget(name) {
      for (const key of entries.keys()) if (key.startsWith(`${name}:`)) entries.delete(key);
    },
    clear: () => entries.clear(),
  };
}
