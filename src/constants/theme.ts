/**
 * Colors, fonts and shapes for the whole app, on iPhone and web.
 *
 * Dark and professional: black page, near-black cards, light text, and the
 * Mercer Island Beach Club blue (#282B73, from mibeachclub.com) for buttons
 * and highlights. Square-ish corners and solid buttons. Change a value here
 * and every screen follows.
 */

import '@/global.css';

import { Platform, type TextStyle } from 'react-native';

const milk = {
  /** Soft navy instead of black. */
  text: '#141C2E',
  textSecondary: '#4F5D73',
  /** Cards, sheets, inputs. */
  background: '#FFFFFF',
  /** Behind the cards on every screen: a milky pale blue. */
  page: '#F1F5FA',
  /** Quiet fills: segment controls, out-of-month days, hovered rows. */
  backgroundElement: '#E6EDF6',
  /** Borders and dividers. */
  backgroundSelected: '#CAD5E4',
  /** Soft club navy, for button fills and highlights. */
  tint: '#3E5C8A',
  /** Hovered or pressed button fill. */
  tintHover: '#334E78',
  /** Blue for links and secondary buttons. */
  link: '#36547F',
  tintSoft: '#E3ECF7',
  onTint: '#FFFFFF',
  /** Top bar. */
  header: '#F1F5FA',
  onHeader: '#1F2A44',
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

/** Corner rounding: soft cards, pill buttons. */
export const Radius = {
  small: 6,
  input: 12,
  button: 12,
  card: 18,
  sheet: 22,
  pill: 999,
} as const;

/** Only floating things (menus, popups) get a shadow. */
export const FloatingShadow = '0px 10px 40px rgba(31, 42, 68, 0.18)';

/** Cards and boxes sit slightly off the page, so the screen feels solid. */
export const CardShadow = '0px 1px 2px rgba(20, 28, 46, 0.08), 0px 6px 18px rgba(20, 28, 46, 0.07)';

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
