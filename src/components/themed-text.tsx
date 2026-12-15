import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { Fonts, font, ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

/**
 * Text in the system font and theme colors.
 */
export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const flat: TextStyle = StyleSheet.flatten([
    { color: theme[themeColor ?? 'text'] },
    type === 'linkPrimary' && { color: theme.link },
    styles[type],
    style,
  ] as StyleProp<TextStyle>) ?? {};
  const face = type === 'code' ? null : font(flat.fontWeight);
  // A tappable text link ("+ Add another time", "Send code") gets a 44 pt tall
  // tap area, sized to its text rather than the whole row.
  const tapArea: TextStyle | null =
    (type === 'link' || type === 'linkPrimary') && rest.onPress
      ? {
          minHeight: 44,
          paddingVertical: Math.max(0, (44 - (flat.lineHeight ?? 30)) / 2),
          alignSelf: flat.alignSelf ?? (flat.textAlign === 'center' ? 'center' : 'flex-start'),
        }
      : null;

  return <Text style={[flat, tapArea, face]} {...rest} />;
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
    fontSize: 17,
    lineHeight: 25,
    fontWeight: 500,
  },
  title: {
    fontSize: 48,
    fontWeight: 600,
    lineHeight: 52,
    letterSpacing: -0.8,
  },
  subtitle: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: 700,
    letterSpacing: -0.5,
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
