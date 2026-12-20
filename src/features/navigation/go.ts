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
 */
export function openSection(home: string, section: string, currentPath: string) {
  if (currentPath !== home) {
    router.dismissTo({ pathname: home as never, params: { section } });
  } else if (Platform.OS === 'web') {
    router.push({ pathname: home as never, params: { section } });
  } else {
    router.setParams({ section });
  }
}
