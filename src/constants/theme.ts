/**
 * Colors, fonts and shapes for the whole app, on iPhone and web.
 *
 * Quiet and clean: by day, outlined boxes on a pale page, a lighter
 * copy of the night look; at night, dark glass with a little light behind it. Ink text, and the Mercer Island Beach Club navy (#282B73, from
 * the club's logo) as the only accent. Each role's first page opens on a full
 * width hero of still water: pale by day, club navy at night.
 * Everything sits on an 8-point grid and one type scale. Change a value here
 * and every screen follows.
 */

import '@/global.css';

import { Platform, type TextStyle } from 'react-native';

const light = {
  /** Ink body text. */
  text: '#161D2B',
  /** Quiet text. At least 4.5:1 on every fill below (page, element, tintSoft). */
  textSecondary: '#474F60',
  /** Faintest text allowed (hints, timestamps): still 4.5:1 on the page. */
  textTertiary: '#4D5565',
  /** Cards, sheets, inputs. */
  background: '#FFFFFF',
  /** Cards and boxes: near white by day, so they stand crisp on the blue light; at night, glass that lets a little of the page's light through. */
  glass: 'rgba(255, 255, 255, 0.72)',
  /** The top bar, the sidebar, menus and sheets: thicker glass, blurred, that text stays easy to read on. */
  glassThick: 'rgba(255, 255, 255, 0.96)',
  /** The outline of a glass card. */
  glassBorder: '#A9C0EA',
  /** A quieter patch in the glass: days outside the month, lessons already over. */
  recessed: 'rgba(37, 99, 235, 0.045)',
  /** Behind the cards on every screen: the club navy, let down to an almost white blue. */
  page: '#F6FAFF',
  /** Light on the page: a bright pool blue from the top corner, water from the bottom one. It fades out behind the content. */
  glowTop: '#BCD6FF',
  glowSide: '#B4E4FB',
  /** Quiet fills: segment controls, out-of-month days, hovered rows. */
  backgroundElement: '#EAF1FD',
  /** Hairline borders and dividers around cards. */
  backgroundSelected: '#D9E4F7',
  /** Borders of things you type into or tick: 3:1 against white, as WCAG asks of controls. */
  inputBorder: '#8A8F9C',
  /** Outline of a secondary button. Lighter than an input's, since the label already says it's a button. */
  controlBorder: '#B9CAEA',
  /** Club navy (mibeachclub.com), for button fills, headings and highlights. */
  tint: '#282B73',
  /** Hovered or pressed button fill. */
  tintHover: '#1E2058',
  /** Links and secondary buttons. */
  link: '#282B73',
  tintSoft: '#E4EDFD',
  onTint: '#FFFFFF',
  /** Top bar. */
  header: '#FFFFFF',
  onHeader: '#161D2B',
  /** Error text, and the outline of a destructive button. */
  danger: '#A31E14',
  /** Fill of a destructive button or a count badge, under white text. */
  dangerFill: '#B42318',
  /** The selected choice in a segmented control: lifted off its `backgroundElement` track. */
  raised: '#FFFFFF',
  /** Dims the page behind a menu, pop-up or drawer. */
  scrim: 'rgba(16, 24, 40, 0.35)',
} as const;

/**
 * The same roles for dark mode. Text pairs are at least 4.5:1 on every fill
 * they sit on, and input borders 3:1 on cards. `tint` is only for fills under
 * white text and for edges; as text or an icon, the accent is `link`.
 */
const dark: Record<keyof typeof light, string> = {
  text: '#ECEFF5',
  textSecondary: '#B3B8C8',
  textTertiary: '#9DA3B5',
  background: '#191E28',
  glass: 'rgba(38, 46, 64, 0.6)',
  glassThick: 'rgba(24, 29, 40, 0.86)',
  glassBorder: 'rgba(189, 205, 239, 0.16)',
  recessed: 'rgba(8, 11, 16, 0.4)',
  page: '#0E121A',
  glowTop: '#1F3054',
  glowSide: '#112B3C',
  backgroundElement: '#232935',
  backgroundSelected: '#2F3747',
  inputBorder: '#737A90',
  controlBorder: '#434c60',
  tint: '#5D76AB',
  tintHover: '#51689A',
  link: '#BDCDEF',
  tintSoft: '#28334A',
  onTint: '#FFFFFF',
  header: '#191E28',
  onHeader: '#ECEFF5',
  danger: '#FF9D92',
  dangerFill: '#C73A2E',
  raised: '#3A4358',
  scrim: 'rgba(0, 0, 0, 0.55)',
};

/**
 * Lesson statuses as soft pastels of the club navy: the further along a lesson
 * is, the deeper the tint. By day a box is an outline with barely a wash of
 * its colour, and the edge carries the depth. Nothing here is a solid block of colour. A muted red
 * is only for a denial or a problem. Every `text` on `fill` is at least 4.5:1.
 * `bar` is for a thin edge or a small dot, `box` tints a whole box, and
 * `boxHover` is that box a little deeper under the mouse.
 */
const lightStatus = {
  open: { text: '#34508A', fill: '#E8F0FE', bar: '#6C8FD6', box: 'rgba(255, 255, 255, 0.72)', boxHover: '#E9F1FF' },
  pending: { text: '#2D4880', fill: '#D9E6FE', bar: '#4C78CF', box: '#F4F8FF', boxHover: '#E0EBFF' },
  approved: { text: '#28427A', fill: '#C5DAFE', bar: '#2F5DBE', box: '#ECF3FF', boxHover: '#D6E5FF' },
  confirmed: { text: '#1F2F6B', fill: '#B0CCFD', bar: '#282B73', box: '#E3EDFF', boxHover: '#CDDFFF' },
  cancelled: { text: '#5B5F6B', fill: '#F0F1F3', bar: '#9AA0AC', box: '#F7F8F9', boxHover: '#EEEFF2' },
  denied: { text: '#8C433A', fill: '#F8EFED', bar: '#C98F86', box: '#FCF6F5', boxHover: '#F8EDEB' },
  neutral: { text: '#4F5666', fill: '#F0F2F5', bar: '#9AA0AC', box: '#F7F8F9', boxHover: '#EEEFF2' },
} as const;
export type StatusKey = keyof typeof lightStatus;
export interface StatusColor {
  text: string;
  fill: string;
  bar: string;
  box: string;
  boxHover: string;
}

/** The same steps for dark mode, where further along means brighter. */
const darkStatus: Record<StatusKey, StatusColor> = {
  open: { text: '#B9C2D6', fill: '#212734', bar: '#7181A6', box: '#1E2430', boxHover: '#272E3E' },
  pending: { text: '#C6CFE2', fill: '#2A3244', bar: '#7B8BAC', box: '#232a39', boxHover: '#2D3649' },
  approved: { text: '#D3DAEA', fill: '#343e55', bar: '#9DACCC', box: '#283143', boxHover: '#333e55' },
  confirmed: { text: '#E0E6F2', fill: '#414d68', bar: '#C6D0E6', box: '#2F394F', boxHover: '#3A4660' },
  cancelled: { text: '#B4B8C5', fill: '#2A2E38', bar: '#7E8494', box: '#1F232C', boxHover: '#292D39' },
  denied: { text: '#E8B4AC', fill: '#3A2624', bar: '#B57A71', box: '#2B1F20', boxHover: '#382728' },
  neutral: { text: '#B3B8C8', fill: '#282E3A', bar: '#7E8494', box: '#1F232C', boxHover: '#292D39' },
};

/** Read these with useTheme() and useStatusColors(), so a screen follows the Appearance setting. */
export const Colors: Record<ColorScheme, Record<keyof typeof light, string>> = { light, dark };
export const StatusColors: Record<ColorScheme, Record<StatusKey, StatusColor>> = { light: lightStatus, dark: darkStatus };

export type ColorScheme = 'light' | 'dark';
export type ThemeColor = keyof typeof light;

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

/**
 * The 8-point grid. Every gap, padding and control height is a multiple of 8.
 * 4 is the one half step, for things that belong together (a label and its
 * value). Use a step as it is: adding or subtracting steps leaves the grid.
 *
 * Distance shows what belongs together: 4 to 8 inside a group, 16 between
 * neighbours, 32 between sections.
 */
export const Spacing = {
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  hero: 48,
  six: 64,
} as const;

/** Heights of things you press: 48 for a thumb, 40 for a mouse. */
export const ControlHeight = { touch: 48, mouse: 40 } as const;

/** Corner rounding: the larger the surface, the rounder. */
export const Radius = {
  small: 8,
  input: 8,
  button: 8,
  card: 16,
  sheet: 24,
  /** Badges, counts and tags. */
  pill: 8,
} as const;

/** Card and box border width: a hairline. */
export const BorderWidth = 1;

/** The lit top edge of a pane of glass at night. */
const GLASS_EDGE_DARK = 'inset 0px 1px 0px rgba(255, 255, 255, 0.08)';

/**
 * Three layers of depth, each with a softer, wider shadow the higher it sits:
 * a box on the page, a box under the mouse, and a menu or sheet over it all.
 */
export const Shadows: Record<ColorScheme, { box: string; lift: string; floating: string }> = {
  light: {
    // An outline casts no shadow.
    box: `0px 0px 0px rgba(16, 24, 40, 0)`,
    lift: `0px 1px 2px rgba(16, 24, 40, 0.05), 0px 8px 16px rgba(16, 24, 40, 0.1)`,
    floating: `0px 2px 6px rgba(16, 24, 40, 0.06), 0px 16px 40px rgba(16, 24, 40, 0.14)`,
  },
  dark: {
    box: `0px 4px 12px rgba(0, 0, 0, 0.2), ${GLASS_EDGE_DARK}`,
    lift: `0px 8px 24px rgba(0, 0, 0, 0.36), ${GLASS_EDGE_DARK}`,
    floating: `0px 24px 64px rgba(0, 0, 0, 0.56), ${GLASS_EDGE_DARK}`,
  },
};

/** Animation timings (ms). Quick and calm: no springs, nothing that reads as lag. */
export const Motion = {
  /** Hover and press feedback. */
  press: 110,
  /** Menus, popovers and folding sections. */
  menu: 160,
  /** A box rising under the mouse and settling back. */
  lift: 180,
  /** Drawers and sheets. */
  sheet: 200,
  /** A form or a warning sliding open under its row. */
  expand: 240,
} as const;

/**
 * The type scale: seven sizes, each clearly bigger than the last, on line heights
 * that keep text on the grid. Text is one of these sizes and nothing between.
 * (The lesson slip is the exception: it copies the club's paper form.)
 */
export const Scale = {
  caption: { fontSize: 12, lineHeight: 16 },
  small: { fontSize: 14, lineHeight: 20 },
  body: { fontSize: 16, lineHeight: 24 },
  title: { fontSize: 20, lineHeight: 28, letterSpacing: -0.3 },
  headline: { fontSize: 28, lineHeight: 36, letterSpacing: -0.6 },
  display: { fontSize: 40, lineHeight: 48, letterSpacing: -1 },
  shout: { fontSize: 56, lineHeight: 64, letterSpacing: -1.6 },
} as const;

/**
 * What each size is for, most important first: the hero's one line, then a page
 * or a figure, then a section, then a card, then its details. Headings are
 * sentence case, weight 600 at most.
 */
export const Type = {
  /** The one line that matters most, in a hero on a wide window. */
  shout: { ...Scale.shout, fontWeight: 600 },
  /** That line in a smaller window. A phone uses h1 instead. */
  display: { ...Scale.display, fontWeight: 600 },
  h1: { ...Scale.headline, fontWeight: 600 },
  /** A figure in a StatTile. */
  stat: { ...Scale.headline, fontWeight: 600 },
  /** A section of a page. */
  h2: { ...Scale.title, fontWeight: 600 },
  /** The name at the top of a card. */
  cardTitle: { ...Scale.body, fontWeight: 600 },
  /** Small headings: a group in the menu, a table column, a weekday. */
  label: { ...Scale.caption, fontWeight: 600 },
  /** Status and tag badges. */
  badge: { ...Scale.caption, fontWeight: 500 },
} as const;

/** How far below the top of the window the bell and account menus open: just under the header. */
export const HEADER_MENU_TOP = Platform.OS === 'web' ? 80 : 96;

export const MaxContentWidth = 800;
