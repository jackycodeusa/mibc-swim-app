/**
 * "Remember me": whether this device keeps people signed in after the app
 * closes, and the last member who signed in here (so the login screen can
 * offer a one-tap "Sign in as Pat").
 */
import { useSyncExternalStore } from 'react';

import { deviceStore } from './device-store';

const REMEMBER = 'mibc.remember';
const LAST = 'mibc.lastMember';

export interface RememberedMember {
  memberId: string;
  displayName: string;
}

function safe<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

/** On unless someone unticked it. */
export const rememberMe = () => safe(() => deviceStore.getItem(REMEMBER) !== 'off', true);
export const setRememberMe = (on: boolean) => safe(() => deviceStore.setItem(REMEMBER, on ? 'on' : 'off'), undefined);

export function lastMember(): RememberedMember | undefined {
  return safe(() => {
    const raw = deviceStore.getItem(LAST);
    return raw ? (JSON.parse(raw) as RememberedMember) : undefined;
  }, undefined);
}

export function saveLastMember(m: RememberedMember | undefined) {
  safe(() => (m ? deviceStore.setItem(LAST, JSON.stringify(m)) : deviceStore.removeItem(LAST)), undefined);
}

/**
 * Storage for the Supabase sign-in token. With Remember me on it's kept on the
 * device; with it off it lives only until the app closes.
 */
const sessionOnly = new Map<string, string>();
export const authStorage = {
  getItem: (k: string) => (rememberMe() ? safe(() => deviceStore.getItem(k), null) : (sessionOnly.get(k) ?? null)),
  setItem: (k: string, v: string) => {
    if (rememberMe()) safe(() => deviceStore.setItem(k, v), undefined);
    else {
      sessionOnly.set(k, v);
      // Remember me is off: don't leave an older saved sign-in on this device
      // (it would come back if someone ticked Remember me later).
      safe(() => deviceStore.removeItem(k), undefined);
    }
  },
  removeItem: (k: string) => {
    sessionOnly.delete(k);
    safe(() => deviceStore.removeItem(k), undefined);
  },
};

/** The sample backend's saved sign-in (sample data has no tokens). */
const SAMPLE = 'mibc.sampleSignIn';
export const sampleSignIn = {
  get: () => (rememberMe() ? safe(() => deviceStore.getItem(SAMPLE), null) : null),
  set: (memberId: string | null) =>
    safe(() => (memberId && rememberMe() ? deviceStore.setItem(SAMPLE, memberId) : deviceStore.removeItem(SAMPLE)), undefined),
};

/**
 * The device's saved member and Remember me setting, for the login screen.
 * Undefined during the web server render (there's no device there), so the
 * page matches when it loads in the browser.
 */
const noSubscribe = () => () => {};
let cachedKey = '';
let cached: { member?: RememberedMember; remember: boolean } | undefined;
function snapshot() {
  const member = lastMember();
  const remember = rememberMe();
  const key = JSON.stringify([member, remember]);
  if (key !== cachedKey || !cached) {
    cachedKey = key;
    cached = { member, remember };
  }
  return cached;
}
export function useRememberedOnDevice() {
  return useSyncExternalStore(noSubscribe, snapshot, () => undefined);
}
