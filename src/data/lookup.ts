/**
 * Look people, times and pictures up by id while drawing a screen.
 *
 *   const swimmerOf = useSwimmerLookup();
 *   swimmerOf(request.swimmerId)?.name
 *
 * Only what a screen really shows is asked for: everything looked up in the
 * same moment goes out as one request, and the screen draws again when the
 * answers arrive (until then a lookup gives undefined). Before, a list of ten
 * lessons downloaded every swimmer in the club to show ten names.
 */
import { useMemo, useSyncExternalStore } from 'react';

import type { Family, Slot, Swimmer } from '@/types/booking';

import { getFamilies, getProfilePhotos, getSlots, getSwimmers, getVersion, onAccountChange, subscribe } from './api';
import { forgetLoader, isNetworkError, newLoaderId, reportLoad, useNetworkStatus } from './network-status';

const listeners = new Set<() => void>();
let arrivals = 0;
const arrived = () => {
  arrivals += 1;
  listeners.forEach((l) => l());
};
function listen(listener: () => void) {
  listeners.add(listener);
  const off = subscribe(listener);
  return () => {
    listeners.delete(listener);
    off();
  };
}

type Lookup<T> = (id: string | undefined) => T | undefined;

function createLookup<T>(load: (ids: string[]) => Promise<Map<string, T>>) {
  const known = new Map<string, T | undefined>();
  /** The data version each id was last asked for at: after a change it's asked for again (the backend remembers what didn't change). */
  const askedAt = new Map<string, string>();
  const waiting = new Set<string>();
  const loaderId = newLoaderId();
  let round = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function ask() {
    timer = undefined;
    const ids = [...waiting];
    waiting.clear();
    const started = round;
    load(ids).then(
      (found) => {
        if (started !== round) return; // someone else signed in meanwhile
        reportLoad(loaderId, false);
        let different = false;
        for (const id of ids) {
          const value = found.get(id);
          if (known.has(id) && known.get(id) === value) continue;
          known.set(id, value);
          different = true;
        }
        if (different) arrived();
      },
      (error: Error) => {
        if (started === round) reportLoad(loaderId, isNetworkError(error));
      },
    );
  }

  onAccountChange(() => {
    round += 1;
    clearTimeout(timer);
    timer = undefined;
    waiting.clear();
    known.clear();
    askedAt.clear();
    forgetLoader(loaderId);
  });

  const at =
    (moment: string): Lookup<T> =>
    (id) => {
      if (!id) return undefined;
      if (askedAt.get(id) !== moment) {
        askedAt.set(id, moment);
        waiting.add(id);
        timer ??= setTimeout(ask, 0);
      }
      return known.get(id);
    };

  return function useLookup(): Lookup<T> {
    const { retryTick } = useNetworkStatus();
    const snapshot = useSyncExternalStore(listen, state, state);
    // A new function each time something arrived, so the screen draws its names again.
    return useMemo(() => {
      void snapshot;
      return at(`${getVersion()}:${retryTick}`);
    }, [snapshot, retryTick]);
  };
}

const state = () => `${getVersion()}:${arrivals}`;
const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]));

export const useSwimmerLookup = createLookup<Swimmer>(async (ids) => byId(await getSwimmers({ ids })));
export const useFamilyLookup = createLookup<Family>(async (ids) => byId(await getFamilies({ ids })));
export const useSlotLookup = createLookup<Slot>(async (ids) => byId(await getSlots({ ids })));
/** Profile pictures by account id. */
export const usePhotoLookup = createLookup<string>(async (ids) => new Map(Object.entries(await getProfilePhotos(ids))));
