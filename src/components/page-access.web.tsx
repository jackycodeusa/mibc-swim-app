import { useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { useSession } from '@/features/auth/session';
import { pageTitle } from '@/features/navigation/page-title';

/** Screens underneath the current one stay on the page, hidden: find the one that shows. */
function visibleMain() {
  return [...document.querySelectorAll<HTMLElement>('main, [role="main"]')].find((el) => el.getClientRects().length > 0);
}

function focusMain() {
  const main = visibleMain();
  if (!main) return;
  main.tabIndex = -1;
  main.focus({ preventScroll: true });
}

/**
 * First thing on every page:
 * - "Skip to main content", which shows when you press Tab, to get past the menu.
 * - The new page's name, read out by screen readers. The app changes pages
 *   without reloading, so the browser doesn't say it.
 */
export function PageAccess() {
  const pathname = usePathname();
  const { section } = useGlobalSearchParams<{ section?: string }>();
  const session = useSession();
  const title = pageTitle(pathname, typeof section === 'string' ? section : undefined, !!session?.needsSetup);
  const [said, setSaid] = useState('');
  const last = useRef(title);
  // Opening the app isn't moving between pages: focus stays at the top until someone presses something.
  const used = useRef(false);
  useEffect(() => {
    const use = () => void (used.current = true);
    window.addEventListener('keydown', use, { once: true });
    window.addEventListener('pointerdown', use, { once: true });
    return () => {
      window.removeEventListener('keydown', use);
      window.removeEventListener('pointerdown', use);
    };
  }, []);
  useEffect(() => {
    if (last.current === title) return;
    last.current = title;
    const t = setTimeout(() => {
      if (!used.current) return;
      setSaid(title);
      // The button that opened this page went away with the old one: start from the new page.
      const active = document.activeElement;
      if (!active || active === document.body || active.getClientRects().length === 0) focusMain();
    }, 250);
    return () => clearTimeout(t);
  }, [title]);
  return (
    <>
      <button type="button" className="skip-link" onClick={focusMain}>
        Skip to main content
      </button>
      <div role="status" aria-live="polite" className="screen-reader-only">
        {said}
      </div>
    </>
  );
}
