import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { getVersion, subscribe } from './api';
import { forgetLoader, isNetworkError, newLoaderId, reportLoad, useNetworkStatus } from './network-status';

/**
 * Load data from the data layer and reload it whenever any role changes
 * something. Pass the values the loader depends on as `deps`. Example:
 *
 *   const { data: slots, loading } = useData(() => getSlots({ instructorId }), [instructorId]);
 *
 * Network failures are also reported to the app-wide "Can't reach the server" notice,
 * whose Retry runs every load again.
 */
export function useData<T>(load: () => Promise<T>, deps: readonly unknown[] = []) {
  const version = useSyncExternalStore(subscribe, getVersion, getVersion);
  const { retryTick } = useNetworkStatus();
  const key = `${version}:${retryTick}:${JSON.stringify(deps)}`;
  const [state, setState] = useState<{ key?: string; data?: T; error?: Error }>({});
  const [id] = useState(newLoaderId);

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let cancelled = false;
    loadRef.current().then(
      (data) => {
        if (cancelled) return;
        reportLoad(id, false);
        setState({ key, data });
      },
      (error: Error) => {
        if (cancelled) return;
        reportLoad(id, isNetworkError(error));
        setState((s) => ({ key, data: s.data, error }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, id]);

  useEffect(() => () => forgetLoader(id), [id]);

  return { data: state.data, error: state.error, loading: state.key !== key };
}
