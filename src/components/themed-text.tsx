import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { ControlHeight, Fonts, font, Scale, ThemeColor, Type } from '@/constants/theme';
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
  // A tappable text link ("+ Add another time", "Send code") gets a thumb-tall
  // tap area, sized to its text rather than the whole row.
  const tapArea: TextStyle | null =
    (type === 'link' || type === 'linkPrimary') && rest.onPress
      ? {
          minHeight: ControlHeight.touch,
          paddingVertical: Math.max(0, (ControlHeight.touch - (flat.lineHeight ?? Scale.small.lineHeight)) / 2),
          alignSelf: flat.alignSelf ?? (flat.textAlign === 'center' ? 'center' : 'flex-start'),
        }
      : null;

  return <Text style={[flat, tapArea, face]} {...rest} />;
}

const styles = StyleSheet.create({
  small: { ...Scale.small, fontWeight: 400 },
  smallBold: { ...Scale.small, fontWeight: 600 },
  default: { ...Scale.body, fontWeight: 400 },
  title: Type.display,
  subtitle: Type.h1,
  link: Scale.small,
  linkPrimary: { ...Scale.small, fontWeight: 600 },
  code: { ...Scale.caption, fontFamily: Fonts.mono },
});
