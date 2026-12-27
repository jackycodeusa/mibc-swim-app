import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Draws its children straight on the page, outside every box. Something placed
 * by window coordinates (`position: 'fixed'`) needs this: inside a box that
 * moves or animates, the browser would measure from that box instead.
 */
export function OnTop({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}
