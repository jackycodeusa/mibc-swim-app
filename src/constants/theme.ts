/**
 * Colors, fonts and shapes for the whole app, on iPhone and web.
 *
 * Black and navy, matching the Mercer Island Beach Club site: a black top bar,
 * near-black text, club navy (#282B73) for actions, rounded white cards and
 * pill buttons. Change a value here and every screen follows.
 */

import '@/global.css';

import { Platform, type TextStyle } from 'react-native';

export const Colors = {
  light: {
    text: '#0B0B14',
    textSecondary: '#55586E',
    /** Cards, sheets. */
    background: '#FFFFFF',
    /** Behind the cards on every screen. */
    page: '#F5F5F8',
    /** Quiet fills: segment controls, out-of-month days, hovered rows. */
    backgroundElement: '#EFEFF5',
    /** Borders and dividers. */
    backgroundSelected: '#D9DAE6',
    /** Mercer Island Beach Club navy. */
    tint: '#282B73',
    tintSoft: '#E8E9F5',
    onTint: '#FFFFFF',
    /** Top bar. */
    header: '#000000',
    onHeader: '#FFFFFF',
    danger: '#C8102E',
  },
  dark: {
    text: '#F2F2F7',
    textSecondary: '#A9ABC2',
    background: '#15162B',
    page: '#0A0A12',
    backgroundElement: '#1E2040',
    backgroundSelected: '#2F3260',
    tint: '#8C90F0',
    tintSoft: '#24275A',
    onTint: '#0A0A12',
    header: '#000000',
    onHeader: '#FFFFFF',
    danger: '#FF6B7D',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Brand blue, for places that can't read the theme (e.g. calendar colors). */
export const Tint = Colors.light.tint;

/**
 * Plus Jakarta Sans, a geometric sans-serif loaded in the root layout. Custom
 * fonts on iPhone need one font name per weight, so pick the face by weight.
 */
export const FontFaces = {
  400: 'PlusJakartaSans_400Regular',
  500: 'PlusJakartaSans_500Medium',
  600: 'PlusJakartaSans_600SemiBold',
  700: 'PlusJakartaSans_700Bold',
  800: 'PlusJakartaSans_800ExtraBold',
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

/** Corner rounding: small chips, inputs, cards, and fully round pills. */
export const Radius = {
  small: 6,
  input: 8,
  card: 12,
  sheet: 16,
  pill: 999,
} as const;

/** Soft card shadow, tinted navy to match the club color. */
export const CardShadow = '0px 1px 2px rgba(26, 28, 77, 0.04), 0px 4px 14px rgba(26, 28, 77, 0.06)';
export const FloatingShadow = '0px 8px 30px rgba(26, 28, 77, 0.18)';

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
