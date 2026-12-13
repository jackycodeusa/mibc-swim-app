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
  /** Soft espresso brown instead of black. */
  text: '#3B2F27',
  textSecondary: '#8A7A6D',
  /** Cards, sheets, inputs. */
  background: '#FFFCF8',
  /** Behind the cards on every screen: warm cream. */
  page: '#F6F0E8',
  /** Quiet fills: segment controls, out-of-month days, hovered rows. */
  backgroundElement: '#EFE6DA',
  /** Borders and dividers. */
  backgroundSelected: '#E2D6C6',
  /** Latte brown, for button fills and highlights. */
  tint: '#8C6A4F',
  /** Hovered or pressed button fill. */
  tintHover: '#795A41',
  /** Brown for links and secondary buttons. */
  link: '#7A5A40',
  tintSoft: '#F1E6D8',
  onTint: '#FFFFFF',
  /** Top bar. */
  header: '#F6F0E8',
  onHeader: '#3B2F27',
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
  button: 999,
  card: 18,
  sheet: 22,
  pill: 999,
} as const;

/** Only floating things (menus, popups) get a shadow. */
export const FloatingShadow = '0px 10px 40px rgba(59, 47, 39, 0.18)';

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
