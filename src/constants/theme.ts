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

const dark = {
  text: '#F3F4F8',
  textSecondary: '#A0A3B8',
  /** Cards, sheets, inputs. */
  background: '#0E0F17',
  /** Behind the cards on every screen. */
  page: '#000000',
  /** Quiet fills: segment controls, out-of-month days, hovered rows. */
  backgroundElement: '#171826',
  /** Borders and dividers. */
  backgroundSelected: '#2A2C40',
  /** Mercer Island Beach Club blue, for button fills and highlights. */
  tint: '#282B73',
  /** Hovered or pressed button fill. */
  tintHover: '#33378F',
  /** Club blue lifted so it reads as text on black (links, secondary buttons). */
  link: '#9CA1FF',
  tintSoft: '#1B1D45',
  onTint: '#FFFFFF',
  /** Top bar. */
  header: '#000000',
  onHeader: '#FFFFFF',
  danger: '#FF6B7D',
} as const;

/**
 * The app is always dark, so iPhone and web look the same whatever the
 * device's light or dark setting is.
 */
export const Colors = { light: dark, dark } as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Club blue fill, and its lighter text version, for places that can't read the theme. */
export const Tint = dark.tint;
export const TintText = dark.link;

/**
 * Open Sans, a plain, widely used business font, loaded in the root layout.
 * Custom fonts on iPhone need one font name per weight, so pick the face by weight.
 */
export const FontFaces = {
  400: 'OpenSans_400Regular',
  500: 'OpenSans_500Medium',
  600: 'OpenSans_600SemiBold',
  700: 'OpenSans_700Bold',
  800: 'OpenSans_800ExtraBold',
} as const;

type Weight = keyof typeof FontFaces;
const WEB_FALLBACK = ', ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

/** Font style for a weight: `{ ...font(700) }` instead of `fontWeight: 700`. */
export function font(weight: TextStyle['fontWeight'] = 500): TextStyle {
  const n = weight === 'bold' ? 700 : weight === 'normal' || weight == null ? 400 : Number(weight) || 400;
  const w = (n >= 800 ? 800 : n >= 700 ? 700 : n >= 600 ? 600 : n >= 500 ? 500 : 400) as Weight;
  // The face already carries the weight; asking for bold again would fake-bold it.
  return {
    fontFamily: FontFaces[w] + (Platform.OS === 'web' ? WEB_FALLBACK : ''),
    fontWeight: 'normal',
  };
}

export const Fonts = Platform.select({
  ios: {
    sans: FontFaces[500],
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: FontFaces[500],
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

/** Corner rounding: crisp, nearly square corners; pills only for status tags. */
export const Radius = {
  small: 3,
  input: 4,
  button: 4,
  card: 6,
  sheet: 8,
  pill: 999,
} as const;

/** Only floating things (menus, popups) get a shadow; everything else uses borders. */
export const FloatingShadow = '0px 12px 40px rgba(0, 0, 0, 0.7)';

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
