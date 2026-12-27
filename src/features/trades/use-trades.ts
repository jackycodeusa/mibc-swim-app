import { getInstructors, getRequests, getSlots, getSwimmers, getTrades } from '@/data/api';
import { useData } from '@/data/use-data';

const LIVE = ['pending', 'approved', 'confirmed'];

/**
 * The trades, with only the lessons and people they're about. An instructor
 * also gets their own lessons, to put up or swap.
 */
export function useTrades(instructorId?: string) {
  return useData(async () => {
    const [trades, instructors] = await Promise.all([getTrades(), getInstructors()]);
    const shown = instructorId
      ? trades.filter((t) => t.status === 'open' || t.fromInstructorId === instructorId || t.takenByInstructorId === instructorId)
      : [
          ...trades.filter((t) => t.status === 'open' || t.status === 'claimed'),
          ...trades.filter((t) => t.status === 'approved' || t.status === 'withdrawn').slice(0, 15),
        ];
    const ids = [...new Set(shown.flatMap((t) => [t.slotId, ...(t.swapSlotId ? [t.swapSlotId] : [])]))];
    const [theirSlots, mySlots, theirRequests, myRequests] = await Promise.all([
      getSlots({ ids }),
      instructorId ? getSlots({ instructorId }) : [],
      getRequests({ slotIds: ids }),
      instructorId ? getRequests({ instructorId }) : [],
    ]);
    const once = <T extends { id: string }>(items: T[]) => [...new Map(items.map((x) => [x.id, x])).values()];
    const requests = once([...myRequests, ...theirRequests]).filter((r) => r.slotId && LIVE.includes(r.status));
    const swimmers = await getSwimmers({ ids: [...new Set(requests.map((r) => r.swimmerId))] });
    return { trades, instructors, slots: once([...mySlots, ...theirSlots]), requests, swimmers };
  }, [instructorId]);
}
