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
    type === 'linkPrimary' && { color: theme.link },
    styles[type],
    style,
  ] as StyleProp<TextStyle>) ?? {};
  const face = type === 'code' || (flat.fontFamily && !flat.fontFamily.startsWith('OpenSans')) ? null : font(flat.fontWeight);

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
    fontSize: 40,
    fontWeight: 700,
    lineHeight: 48,
  },
  subtitle: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: 700,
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
