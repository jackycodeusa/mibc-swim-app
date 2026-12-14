import { useSyncExternalStore } from 'react';

/**
 * A tiny store of which data loads are failing right now, so one notice at
 * the top of the app can say "Can't reach the server." instead of every
 * screen handling it. useData reports here; NetworkNotice reads it.
 */

const failing = new Set<number>();
const listeners = new Set<() => void>();
let nextId = 1;
let retryTick = 0;
let snapshot = { failing: false, retryTick: 0 };

function emit() {
  snapshot = { failing: failing.size > 0, retryTick };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;

/** True for errors that mean the request never got an answer (offline, server down, blocked). */
export function isNetworkError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /failed to fetch|network ?error|load failed|network ?request ?failed|fetch failed|timed? ?out|offline/i.test(message);
}

/** A new id for one useData call. */
export function newLoaderId() {
  return nextId++;
}

/** Record whether a loader's latest attempt failed. */
export function reportLoad(id: number, failed: boolean) {
  const had = failing.has(id);
  if (failed === had) return;
  if (failed) failing.add(id);
  else failing.delete(id);
  emit();
}

/** A loader that is gone (screen closed) no longer counts as failing. */
export function forgetLoader(id: number) {
  if (failing.delete(id)) emit();
}

/** Run every data load again. */
export function retryAll() {
  retryTick += 1;
  emit();
}

export function useNetworkStatus() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
