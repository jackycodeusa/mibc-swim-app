import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';

import type { ViewRef } from '@/components/reveal';

/**
 * Long lists draw a screenful or two at first and add the rest while someone
 * scrolls towards the end, so a list of a thousand boxes opens as fast as a
 * list of ten. Nothing looks different: the next boxes are there before the
 * end comes into view.
 */

/** Screen gives this to its page: call back whenever it scrolls. */
export const ScrollContext = createContext<((onScroll: () => void) => () => void) | undefined>(undefined);

/** How far below the window's edge (in px) the next boxes are added. */
const AHEAD = 1500;
const FIRST = 40;
const STEP = 60;

export interface Growing {
  /** How many items to draw now. */
  count: number;
  /** Goes on the list. */
  attach: (view: ViewRef | null) => void;
  onLayout: () => void;
}

/**
 * How much of a list of `total` items to draw. `onMore` is for a list that
 * comes from the server a page at a time: it's called when everything here is
 * drawn and the end is near, once for each length.
 */
export function useGrowing(total: number, onMore?: () => void): Growing {
  const listen = use(ScrollContext);
  const windowHeight = useWindowDimensions().height;
  const [count, setCount] = useState(FIRST);
  const view = useRef<ViewRef | null>(null);
  const askedAt = useRef(-1);
  const left = count < total;
  const active = !!listen && (left || !!onMore);

  const check = useCallback(() => {
    if (!active) return;
    view.current?.measureInWindow((_x, y, width, height) => {
      // No size: it isn't showing (a page further back).
      if (!width || !height || y + height > windowHeight + AHEAD) return;
      if (left) setCount((c) => c + STEP);
      else if (onMore && askedAt.current !== total) {
        askedAt.current = total;
        onMore();
      }
    });
  }, [active, left, total, onMore, windowHeight]);

  useEffect(() => (active ? listen?.(check) : undefined), [active, listen, check]);
  // Also right after drawing: a short window, or a list that starts at the top.
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(check, 50);
    return () => clearTimeout(t);
  }, [active, check, count]);

  const attach = useCallback((v: ViewRef | null) => {
    view.current = v;
  }, []);
  return { count: listen ? count : total, attach, onLayout: check };
}
