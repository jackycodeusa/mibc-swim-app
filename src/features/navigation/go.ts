import { router, type Href } from 'expo-router';
import { Platform } from 'react-native';

/**
 * Go back to the previous screen, or to `fallback` when there is nothing to
 * go back to (the page was opened by a link, a new tab or a reload). Use this
 * instead of a bare router.back(), which does nothing without history and
 * leaves the person stuck.
 */
export function goBack(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

/**
 * Open a section of a role's home (the sidebar's sections). On the web this
 * adds a browser history entry, so the browser's Back button returns to the
 * previous section instead of leaving the app. Phones keep one home screen
 * and just switch the section.
 *
 * On the web the stack keeps at most one home screen per section: opening a
 * section that is already open further down brings that screen to the top
 * instead of mounting another copy of the whole home (a long session would
 * otherwise pile up dozens of hidden copies that all re-render on every
 * change). The browser still gets a new history entry each time.
 *
 * `instructor` opens Book a lesson showing one instructor's times only. It is
 * always set (or cleared), so an old choice never sticks to the next visit.
 */
export function openSection(home: string, section: string, currentPath: string, instructor?: string) {
  const params = { section, instructor };
  if (currentPath !== home) {
    router.dismissTo({ pathname: home as never, params });
  } else if (Platform.OS === 'web') {
    router.navigate({ pathname: home as never, params }, { dangerouslySingular: sectionId });
  } else {
    router.setParams(params);
  }
}

/** One home screen per section (see openSection). */
function sectionId(_name: string, params: Record<string, unknown> | undefined) {
  const section = params?.section;
  return `section:${typeof section === 'string' ? section : ''}`;
}
