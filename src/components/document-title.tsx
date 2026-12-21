/**
 * Browser tab titles are web only (document-title.web.tsx). Phones must not
 * load expo-router/head: on iPhone it is for Handoff, and without a web
 * address in app.json a release build pops up "Expo Head: Add the handoff
 * origin…" on every page.
 */
export function DocumentTitle() {
  return null;
}
