import type { ReactNode } from 'react';

/** Web only (on-top.web.tsx). On the iPhone app, a Modal does this job. */
export function OnTop(_: { children: ReactNode }) {
  return null;
}
