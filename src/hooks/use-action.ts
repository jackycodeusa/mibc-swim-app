import { useState } from 'react';

/**
 * Run a data call from a button: `busy` while it runs, `error` with the plain
 * English message if it fails. Returns true when it worked.
 */
export function useAction() {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  async function run(key: string, action: () => Promise<unknown>): Promise<boolean> {
    setError(undefined);
    setBusy(key);
    try {
      await action();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(undefined);
    }
  }
  return { busy, error, run, setError };
}
