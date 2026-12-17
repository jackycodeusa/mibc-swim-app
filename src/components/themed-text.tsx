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
  const face = type === 'code' || flat.fontFamily ? null : font(flat.fontWeight);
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
    fontWeight: 400,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: 600,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: 400,
  },
  title: {
    fontSize: 40,
    fontWeight: 600,
    lineHeight: 46,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: 600,
    letterSpacing: -0.4,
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
