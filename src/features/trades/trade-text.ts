import { formatWhen } from '@/components/basics';
import { LEVEL_LABEL, repeatText } from '@/features/calendar/events';
import { matchLevel } from '@/features/scheduling/matching';
import type { Instructor, Request, ShiftTrade, Slot, Swimmer, SwimLevel } from '@/types/booking';

const LIVE = ['pending', 'approved', 'confirmed'];

/** "Tue, Jan 12 · 4:00 PM · 30 min · One-time lesson · Ellie Morgan" */
export function slotText(slot: Slot | undefined, requests: Request[] = [], swimmers: Swimmer[] = []) {
  if (!slot) return 'A lesson that was removed';
  const who = requests
    .filter((r) => r.slotId === slot.id && LIVE.includes(r.status))
    .map((r) => swimmers.find((s) => s.id === r.swimmerId)?.name)
    .filter(Boolean);
  return [formatWhen(slot.start), `${slot.lengthMinutes} min`, repeatText(slot), who.length ? who.join(' and ') : 'No swimmer booked yet']
    .filter(Boolean)
    .join(', ');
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
