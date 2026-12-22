import { CANCEL_HOURS } from '@/constants/club';

import { pacificNow } from './dates';

/** A family pays nothing for cancelling lessons that start after this (Pacific time). Closer ones stay charged. */
export const freeCancelAfter = (now = new Date()) => pacificNow(new Date(now.getTime() + CANCEL_HOURS * 3_600_000));
