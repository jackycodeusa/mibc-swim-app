import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

/**
 * Small, quick animations shared by the whole app, so everything moves the
 * same way on iPhone and web: buttons that give a little when pressed, a tab
 * highlight that slides, and content that wipes in from the side.
 */

const EASE = Easing.bezier(0.25, 0.1, 0.25, 1);
const SPRING = { damping: 22, stiffness: 320, mass: 0.6 };

/** Gentle fade for things that open and close (menus, folded sections). */
export const FadeInSoft = FadeIn.duration(180);
export const FadeOutSoft = FadeOut.duration(120);

type PressStyle = StyleProp<ViewStyle> | ((state: { pressed: boolean; hovered?: boolean }) => StyleProp<ViewStyle>);

/** Roles that Space should toggle. React Native Web only presses role=button on Space. */
const SPACE_ROLES = ['checkbox', 'switch', 'radio'];

/**
 * A Pressable that shrinks slightly while held and springs back on release.
 * Drop-in for Pressable; `style` can still be a function of pressed/hovered.
 * On the web, Space presses a checkbox, switch or radio too (as in a browser).
 */
export function PressScale({
  style,
  children,
  scaleTo = 0.96,
  containerStyle,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style'> & {
  style?: PressStyle;
  /** Style for the outer box, e.g. `{ flex: 1 }` when the button should stretch. */
  containerStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  children?: ReactNode;
}) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  const role = rest.role ?? rest.accessibilityRole;
  const spaceToggles = Platform.OS === 'web' && !!role && SPACE_ROLES.includes(role);
  // React Native Web leaves Enter on role="link" to the browser, but a link
  // drawn as a <div> (no href) never gets a click from it. Do it ourselves.
  const enterFollows = Platform.OS === 'web' && role === 'link' && !(rest as { href?: string }).href;
  const onKeyDown =
    spaceToggles || enterFollows
      ? (e: { key: string; target: unknown; currentTarget: unknown; preventDefault: () => void }) => {
          if (e.target !== e.currentTarget) return;
          if (spaceToggles && e.key === ' ') {
            e.preventDefault(); // don't scroll the page
            if (!disabled) rest.onPress?.(e as never);
          } else if (enterFollows && e.key === 'Enter') {
            e.preventDefault();
            if ((e as { repeat?: boolean }).repeat) return; // holding Enter opens it once
            if (!disabled) rest.onPress?.(e as never);
          }
        }
      : undefined;
  return (
    <Animated.View style={[containerStyle, animated]}>
      <Pressable
        {...rest}
        {...(onKeyDown && ({ onKeyDown } as object))}
        disabled={disabled}
        onPressIn={(e) => {
          if (!disabled) scale.set(withSpring(scaleTo, SPRING));
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          scale.set(withSpring(1, SPRING));
          onPressOut?.(e);
        }}
        style={style as PressableProps['style']}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * The white pill behind the selected item of a segmented control. It slides
 * to whichever item is selected. Give it each item's measured box.
 */
export function SlidingHighlight({
  frames,
  index,
  style,
}: {
  frames: { x: number; width: number }[];
  index: number;
  style?: StyleProp<ViewStyle>;
}) {
  const x = useSharedValue(0);
  const width = useSharedValue(0);
  const ready = useRef(false);
  const frame = frames[index];

  useEffect(() => {
    if (!frame) return;
    if (!ready.current) {
      // First measurement: jump into place without animating from zero.
      x.set(frame.x);
      width.set(frame.width);
      ready.current = true;
    } else {
      x.set(withTiming(frame.x, { duration: 260, easing: EASE }));
      width.set(withTiming(frame.width, { duration: 260, easing: EASE }));
    }
  }, [frame, x, width]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
    width: width.get(),
  }));
  if (!frame) return null;
  return <Animated.View pointerEvents="none" style={[styles.highlight, style, animated]} />;
}

/** Keeps the measured box of each item in a row, for SlidingHighlight. */
export function useFrames(count: number) {
  const [frames, setFrames] = useState<{ x: number; width: number }[]>(() => Array(count).fill(undefined));
  const onLayoutAt = (i: number) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setFrames((prev) => {
      if (prev[i] && prev[i].x === x && prev[i].width === width) return prev;
      const next = [...prev];
      next[i] = { x, width };
      return next;
    });
  };
  return { frames, onLayoutAt };
}

/**
 * Content that wipes in from the side when it first appears. Render it with a
 * `key` of the selected tab, and `from` set to the side the new tab is on.
 */
export function WipeIn({
  from = 'right',
  children,
  style,
}: {
  from?: 'left' | 'right';
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(1, { duration: 280, easing: EASE }));
  }, [progress]);
  const offset = from === 'right' ? 28 : -28;
  const animated = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateX: (1 - progress.get()) * offset }],
  }));
  return <Animated.View style={[animated, style]}>{children}</Animated.View>;
}

/**
 * Shows the content for the selected tab, wiping it in from the side the new
 * tab is on (right when moving forward, left when moving back).
 */
export function TabPanel({ index, children }: { index: number; children: ReactNode }) {
  const [prev, setPrev] = useState(index);
  const [from, setFrom] = useState<'left' | 'right'>('right');
  if (prev !== index) {
    setFrom(index > prev ? 'right' : 'left');
    setPrev(index);
  }
  return (
    <WipeIn key={index} from={from} style={styles.panel}>
      {children}
    </WipeIn>
  );
}

/** A small arrow that turns when a section opens. */
export function Chevron({ open, color }: { open: boolean; color: string }) {
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.set(withTiming(open ? 1 : 0, { duration: 200, easing: EASE }));
  }, [open, turn]);
  const animated = useAnimatedStyle(() => ({
    transform: [{ rotate: `${turn.get() * 90}deg` }],
  }));
  return (
    <Animated.View style={[styles.chevronBox, animated]}>
      <View style={[styles.chevron, { borderColor: color }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  highlight: { position: 'absolute', top: 3, bottom: 3, left: 0 },
  /** Blocks inside a tab (a search box, a calendar bar, a grid) never touch. */
  panel: { gap: 24 },
  chevronBox: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevron: {
    width: 7,
    height: 7,
    borderRightWidth: 2,
    borderTopWidth: 2,
    transform: [{ rotate: '45deg' }],
    marginLeft: -2,
  },
});
