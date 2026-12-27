import { useEffect, useState } from 'react';

import { BACKEND } from './api';

/** What was typed, once the typing pauses: a search asks the server once per word, not once per letter. */
export function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), BACKEND === 'supabase' && value ? 250 : 0);
    return () => clearTimeout(t);
  }, [value]);
  return settled;
}
