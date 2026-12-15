/**
 * Colors, fonts and shapes for the whole app, on iPhone and web.
 *
 * Styled after mibeachclub.com: white cards on a pale page, and the
 * Mercer Island Beach Club navy (#282B73, from the club's logo and headings)
 * for buttons, headings and highlights, with the club's darker navy (#1A1C4D)
 * for hovered and pressed fills. Square-ish corners and solid buttons. Change a value here
 * and every screen follows.
 */

import '@/global.css';

import { Platform, type TextStyle } from 'react-native';

const milk = {
  /** Near-black body text. */
  text: '#14161C',
  /** Quiet text. At least 4.5:1 on every fill below (page, element, tintSoft). */
  textSecondary: '#474C58',
  /** Cards, sheets, inputs. */
  background: '#FFFFFF',
  /** Behind the cards on every screen: a milky pale blue. */
  page: '#F4F5F9',
  /** Quiet fills: segment controls, out-of-month days, hovered rows. */
  backgroundElement: '#ECEDF4',
  /** Borders and dividers: navy-tinted so cards read as solid boxes. */
  backgroundSelected: '#C8CADF',
  /** Club navy (mibeachclub.com), for button fills, headings and highlights. */
  tint: '#282B73',
  /** Hovered or pressed button fill. */
  tintHover: '#1A1C4D',
  /** Blue for links and secondary buttons. */
  link: '#282B73',
  tintSoft: '#E6E7F2',
  onTint: '#FFFFFF',
  /** Top bar. */
  header: '#FFFFFF',
  onHeader: '#1D1D1F',
  danger: '#B4483C',
} as const;

/**
 * One soft, warm palette everywhere, so iPhone and web look the same whatever
 * the device's light or dark setting is.
 */
export const Colors = { light: milk, dark: milk } as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Club blue fill, and its lighter text version, for places that can't read the theme. */
export const Tint = milk.tint;
export const TintText = milk.link;

/**
 * The system font: San Francisco on iPhone and Mac, Segoe UI on Windows,
 * Roboto on Android. Nothing to download, and weights work as normal.
 */
const SYSTEM = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default:
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", "Segoe UI", Helvetica, Arial, sans-serif',
});

/** Font style for a weight: `{ ...font(600) }`. */
export function font(weight: TextStyle['fontWeight'] = 400): TextStyle {
  return { fontFamily: SYSTEM, fontWeight: weight ?? 400 };
}

export const Fonts = Platform.select({
  ios: {
    sans: 'System',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'sans-serif',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Corner rounding: small and square-ish. Nothing in the app is a circle or a full pill. */
export const Radius = {
  small: 6,
  input: 8,
  button: 8,
  card: 12,
  sheet: 14,
  /** Badges, counts and tags: a small radius, never fully round. */
  pill: 6,
} as const;

/** Card and box border width: a solid, heavier outline. */
export const BorderWidth = 1.5;

/** Only floating things (menus, popups) get a shadow. */
export const FloatingShadow = '0px 10px 40px rgba(31, 42, 68, 0.18)';

/** Cards and boxes sit slightly off the page, so the screen feels solid. */
export const CardShadow = '0px 1px 3px rgba(0, 0, 0, 0.06), 0px 10px 30px rgba(0, 0, 0, 0.08)';

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
