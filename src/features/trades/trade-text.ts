import { LEVEL_LABEL } from '@/features/calendar/events';
import { matchLevel } from '@/features/scheduling/matching';
import { lessonsAhead, nextStart } from '@/features/scheduling/series';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer, SwimLevel } from '@/types/booking';

const LIVE = ['pending', 'approved', 'confirmed'];

/** Only a booked or weekly lesson can go up for trade. A one-time open time nobody asked for is just closed. */
export const canTrade = (slot: Slot, booked: boolean) => booked || slot.bookingType === 'recurring';

/** Lessons other instructors put up that can still be taken: SOS ones first, then the soonest. One that already happened is left out. */
export function upForGrabs(trades: ShiftTrade[], slots: Slot[], instructorId: string) {
  const slotOf = new Map(slots.map((s) => [s.id, s]));
  return trades
    .flatMap((trade) => {
      const slot = slotOf.get(trade.slotId);
      return slot && trade.status === 'open' && trade.fromInstructorId !== instructorId && slot.status !== 'cancelled' && lessonsAhead(slot).length > 0
        ? [{ trade, slot }]
        : [];
    })
    .sort((a, b) => Number(!!b.trade.sosAt) - Number(!!a.trade.sosAt) || nextStart(a.slot).localeCompare(nextStart(b.slot)));
}

/**
 * Who is in another instructor's lesson, without names (an instructor can't
 * read a colleague's bookings): "1 swimmer, Beginner".
 */
export function swimmersByLevel(levels: SwimLevel[] | undefined) {
  if (!levels) return '';
  if (!levels.length) return 'No swimmer booked yet';
  return `${levels.length} swimmer${levels.length === 1 ? '' : 's'}, ${[...new Set(levels)].map((l) => LEVEL_LABEL[l] ?? l).join(' and ')}`;
}

/** The swimmers booked into a slot, by name. */
export function swimmerNames(slot: Slot | undefined, requests: Request[] = [], swimmers: Swimmer[] = []) {
  if (!slot) return '';
  const who = requests
    .filter((r) => r.slotId === slot.id && LIVE.includes(r.status))
    .map((r) => swimmers.find((s) => s.id === r.swimmerId)?.name)
    .filter(Boolean);
  return who.length ? who.join(' and ') : 'No swimmer booked yet';
}

/** Levels of the swimmers booked into a slot (the level matching uses). */
export function slotLevels(slot: Slot | undefined, requests: Request[] = [], swimmers: Swimmer[] = []): SwimLevel[] {
  if (!slot) return [];
  return requests
    .filter((r) => r.slotId === slot.id && LIVE.includes(r.status))
    .flatMap((r) => {
      const swimmer = swimmers.find((s) => s.id === r.swimmerId);
      return swimmer ? [matchLevel(swimmer)] : [];
    });
}

/**
 * Why this instructor can't teach a lesson with swimmers at these levels, or
 * undefined when they can. Same rule as isEligible() and the server's check.
 */
export function cantTeachReason(instructor: Instructor | undefined, levels: SwimLevel[] | undefined, you = true) {
  if (!instructor || !levels) return undefined;
  const who = you ? 'you' : instructor.name;
  if (!instructor.active) return `${you ? 'Your account' : instructor.name} isn’t active.`;
  const missing = levels.find((l) => !instructor.levelsTaught.includes(l));
  if (!missing) return undefined;
  return `The swimmer is ${LEVEL_LABEL[missing] ?? missing}, a level ${who} ${you ? 'don’t' : 'doesn’t'} teach.`;
}

export const TRADE_KIND: Record<ShiftTrade['kind'], string> = {
  giveaway: 'Up for grabs',
  swap: 'Swap for one of yours',
};

export const TRADE_STATUS: Record<ShiftTrade['status'], { label: string; tone: 'waiting' | 'done' | 'problem' | 'neutral' }> = {
  open: { label: 'On the board', tone: 'waiting' },
  claimed: { label: 'Waiting for a manager', tone: 'waiting' },
  approved: { label: 'Approved', tone: 'done' },
  denied: { label: 'Denied', tone: 'problem' },
  withdrawn: { label: 'Taken down', tone: 'neutral' },
};
