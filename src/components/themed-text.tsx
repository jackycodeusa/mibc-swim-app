import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { Fonts, font, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

/**
 * Text in the app font and theme colors. Screens can keep writing
 * `fontWeight: 700`; this swaps it for the matching font face.
 */
export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const flat: TextStyle = StyleSheet.flatten([
    { color: theme[themeColor ?? 'text'] },
    type === 'linkPrimary' && { color: theme.tint },
    styles[type],
    style,
  ] as StyleProp<TextStyle>) ?? {};
  const face = type === 'code' || (flat.fontFamily && !flat.fontFamily.startsWith('PlusJakarta')) ? null : font(flat.fontWeight);

  return <Text style={[flat, face]} {...rest} />;
}

const styles = StyleSheet.create({
  small: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 500,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 700,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 500,
  },
  title: {
    fontSize: 44,
    fontWeight: 800,
    lineHeight: 52,
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: 700,
    letterSpacing: -0.6,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 14,
    fontWeight: 600,
  },
  code: {
    fontFamily: Fonts.mono,
    fontSize: 12,
  },
});
