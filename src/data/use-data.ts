import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { getVersion, subscribe } from './api';

/**
 * Load data from the data layer and reload it whenever any role changes
 * something. Pass the values the loader depends on as `deps`. Example:
 *
 *   const { data: slots, loading } = useData(() => getSlots({ instructorId }), [instructorId]);
 */
export function useData<T>(load: () => Promise<T>, deps: readonly unknown[] = []) {
  const version = useSyncExternalStore(subscribe, getVersion, getVersion);
  const key = `${version}:${JSON.stringify(deps)}`;
  const [state, setState] = useState<{ key?: string; data?: T; error?: Error }>({});

  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let cancelled = false;
    loadRef.current().then(
      (data) => !cancelled && setState({ key, data }),
      (error: Error) => !cancelled && setState((s) => ({ key, data: s.data, error })),
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  return { data: state.data, error: state.error, loading: state.key !== key };
}
