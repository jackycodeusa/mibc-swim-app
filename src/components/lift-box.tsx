import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { EASE, PressScale } from '@/components/motion';
import { BorderWidth, Motion, Radius, Spacing, type StatusColor } from '@/constants/theme';
import { useShadows, useTheme } from '@/hooks/use-theme';

const timing = { duration: Motion.lift, easing: EASE, reduceMotion: ReduceMotion.System };

/**
 * The motion of a box that does something when clicked: it rises under the
 * mouse and its colour deepens a little to `hoverFill`, it dips while pressed, and settles back when the mouse leaves. Put
 * `handlers` on a pressable that stays still and `moving` on the box drawn
 * inside it: if the pressable itself moved, its bottom edge would slip out
 * from under the mouse and the box would flicker.
 */
export function useLift(enabled = true, hoverFill?: string) {
  const theme = useTheme();
  const shadows = useShadows();
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const up = enabled && hovered;
  const down = enabled && pressed;
  const lift = useSharedValue(0);
  const dip = useSharedValue(0);
  useEffect(() => {
    lift.set(withTiming(up && !down ? 1 : 0, timing));
    dip.set(withTiming(down ? 1 : 0, timing));
  }, [up, down, lift, dip]);
  const motion = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.get() * -4 }, { scale: 1 - dip.get() * 0.03 }],
  }));
  return {
    handlers: {
      onHoverIn: () => setHovered(true),
      onHoverOut: () => setHovered(false),
      onPressIn: () => setPressed(true),
      onPressOut: () => setPressed(false),
    },
    moving: [styles.eased, up && { borderColor: theme.link, backgroundColor: hoverFill ?? theme.tintSoft, boxShadow: shadows.lift }, motion],
  };
}

/** The look of every small box: a pane of glass standing just off the page. */
export function useBoxStyle(): StyleProp<ViewStyle> {
  const theme = useTheme();
  const shadows = useShadows();
  return [styles.box, { backgroundColor: theme.glass, borderColor: theme.glassBorder, boxShadow: shadows.box }];
}

/** A small box. With `onPress` it lifts under the mouse and settles back; without, it stays flat so it doesn't look clickable. */
export function LiftBox({
  children,
  onPress,
  color,
  style,
  containerStyle,
  role = 'button',
  label,
}: {
  children: ReactNode;
  onPress?: () => void;
  /** Tints the box softly in a lesson status colour. Clear glass without it. */
  color?: StatusColor;
  /** Extra style for the drawn box. */
  style?: StyleProp<ViewStyle>;
  /** Size and place of the box among its neighbours. */
  containerStyle?: StyleProp<ViewStyle>;
  role?: 'button' | 'link';
  /** A fuller name for screen readers. */
  label?: string;
}) {
  const base = [useBoxStyle(), color && { backgroundColor: color.box, borderColor: `${color.bar}80` }];
  const { handlers, moving } = useLift(!!onPress, color?.boxHover);
  if (!onPress) {
    return (
      <View style={containerStyle}>
        <View style={[base, styles.fill, style]}>{children}</View>
      </View>
    );
  }
  return (
    <PressScale
      accessibilityRole={role}
      accessibilityLabel={label}
      onPress={onPress}
      {...handlers}
      containerStyle={containerStyle}
      style={[styles.fill, styles.target]}>
      <Animated.View style={[base, styles.fill, style, moving]}>{children}</Animated.View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: BorderWidth, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  fill: { flexGrow: 1 },
  /** Rounds the keyboard focus ring to match the box. */
  target: { borderRadius: Radius.card },
  eased:
    Platform.OS === 'web'
      ? ({ transitionProperty: 'border-color, background-color, box-shadow', transitionDuration: `${Motion.lift}ms`, transitionTimingFunction: 'ease-out' } as ViewStyle)
      : {},
});
