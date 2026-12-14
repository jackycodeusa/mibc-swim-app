import { formatWhen } from '@/components/basics';
import { repeatText } from '@/features/calendar/events';
import type { Request, ShiftTrade, Slot, Swimmer } from '@/types/booking';

const LIVE = ['pending', 'approved', 'confirmed'];

/** "Tue, Jan 12 · 4:00 PM · 30 min · One-time lesson · Ellie Example" */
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

export const TRADE_KIND: Record<ShiftTrade['kind'], string> = {
  giveaway: 'Up for grabs',
  swap: 'Swap for one of yours',
};

export const TRADE_STATUS: Record<ShiftTrade['status'], { label: string; tone: 'waiting' | 'done' | 'problem' }> = {
  open: { label: 'On the board', tone: 'waiting' },
  claimed: { label: 'Waiting for a manager', tone: 'waiting' },
  approved: { label: 'Approved', tone: 'done' },
  denied: { label: 'Denied', tone: 'problem' },
  withdrawn: { label: 'Taken down', tone: 'problem' },
};
