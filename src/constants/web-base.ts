/**
 * The folder the website is served from ("/mibc-swim-app" on GitHub Pages),
 * or '' at the top of a domain. Expo fills this in when it builds; the router
 * adds it to its own links, so it's only needed for addresses made by hand.
 */
export const WEB_BASE = (process.env.EXPO_BASE_URL ?? '').replace(/\/+$/, '');
