/**
 * The Appearance setting: light, dark, or whatever this device uses. Saved on
 * this device, like Remember me, so it also covers the sign-in page.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

import type { ColorScheme } from '@/constants/theme';
import { deviceStore } from '@/data/device-store';

export type AppearanceSetting = ColorScheme | 'system';

/** Also read by the script in src/app/+html.tsx, before the web page first paints. */
export const APPEARANCE_KEY = 'mibc.appearance';
/** Until someone picks: the club's light look. */
const DEFAULT: AppearanceSetting = 'light';

const parse = (raw: string | null): AppearanceSetting => (raw === 'light' || raw === 'dark' || raw === 'system' ? raw : DEFAULT);

function read(): AppearanceSetting {
  try {
    return parse(deviceStore.getItem(APPEARANCE_KEY));
  } catch {
    return DEFAULT;
  }
}

let setting = read();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** iPhone and Android: the keyboard, alerts and other system parts follow too. (The web has no such call.) */
function applyToDevice() {
  Appearance.setColorScheme?.(setting === 'system' ? 'auto' : setting);
}
applyToDevice();

export function setAppearance(next: AppearanceSetting) {
  setting = next;
  try {
    deviceStore.setItem(APPEARANCE_KEY, next);
  } catch {
    // Storage is off (a private window): it still applies until the app closes.
  }
  applyToDevice();
  notify();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const system = Appearance.addChangeListener(onChange);
  return () => {
    listeners.delete(onChange);
    system.remove();
  };
}

// Web: a change in one tab reaches the others.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof document !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== APPEARANCE_KEY && e.key !== null) return;
    setting = parse(e.newValue);
    notify();
  });
}

/** Web: paper is white, so a page prints in the light colours. */
let printing = false;
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const print = (on: boolean) => () => {
    printing = on;
    notify();
  };
  window.addEventListener('beforeprint', print(true));
  window.addEventListener('afterprint', print(false));
}

/** The colours in use right now. */
export function currentScheme(): ColorScheme {
  if (printing) return 'light';
  if (setting !== 'system') return setting;
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}

/** What the person picked. */
export function useAppearance() {
  return useSyncExternalStore(subscribe, () => setting, () => DEFAULT);
}

/** Holds everything inside to one look, whatever the setting: a paper lesson slip stays paper. */
export const FixedScheme = createContext<ColorScheme | undefined>(undefined);

/** Light or dark, for this part of the app. The web server always renders light. */
export function useScheme(): ColorScheme {
  const scheme = useSyncExternalStore<ColorScheme>(subscribe, currentScheme, () => 'light');
  return useContext(FixedScheme) ?? scheme;
}
