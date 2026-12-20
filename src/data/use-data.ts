import { NavigationContext } from 'expo-router/react-navigation';
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';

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
 *
 * A screen that isn't showing (one further back in the stack, e.g. an earlier
 * section on the web, where each section is its own history entry) doesn't
 * reload on every change; it catches up when it shows again.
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

  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return;
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);

  const loadedKey = useRef<string>(undefined);
  useEffect(() => {
    // Hidden: wait. Shown again: load only if something changed meanwhile.
    if (!focused && loadedKey.current !== undefined) return;
    if (loadedKey.current === key) return;
    let cancelled = false;
    loadRef.current().then(
      (data) => {
        if (cancelled) return;
        reportLoad(id, false);
        loadedKey.current = key;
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
  }, [key, id, focused]);

  useEffect(() => () => forgetLoader(id), [id]);

  return { data: state.data, error: state.error, loading: state.key !== key };
}
