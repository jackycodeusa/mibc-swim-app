import { useEffect, useState } from 'react';

import { pacificNow } from '@/features/calendar/dates';

const minuteNow = () => pacificNow().slice(0, 16);

/**
 * The club's wall-clock time to the minute, "2027-01-12T16:05". It keeps up
 * while a screen stays open, so a lesson leaves the list when it ends.
 */
export function useNow(): string {
  const [now, setNow] = useState(minuteNow);
  useEffect(() => {
    // Only a new minute draws the screen again.
    const t = setInterval(() => setNow(minuteNow()), 10_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
