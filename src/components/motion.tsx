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
  ReduceMotion,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Motion, Spacing } from '@/constants/theme';

/**
 * Small, quick, calm animations shared by the whole app, so everything moves
 * the same way on iPhone and web: buttons that dim slightly when pressed, a
 * tab highlight that glides, and content that fades in. No springs or bounces,
 * and the system "reduce motion" setting is respected.
 */

export const EASE = Easing.bezier(0.2, 0, 0, 1);
const TIMING = (duration: number) => ({ duration, easing: EASE, reduceMotion: ReduceMotion.System });

/** Gentle fade for things that open and close (menus, folded sections). */
export const FadeInSoft = FadeIn.duration(Motion.menu).reduceMotion(ReduceMotion.System);
export const FadeOutSoft = FadeOut.duration(Motion.press).reduceMotion(ReduceMotion.System);

type PressStyle = StyleProp<ViewStyle> | ((state: { pressed: boolean; hovered?: boolean }) => StyleProp<ViewStyle>);

/** Roles that Space should toggle. React Native Web only presses role=button on Space. */
const SPACE_ROLES = ['checkbox', 'switch', 'radio'];

/** Groups whose choices the arrow keys move between, as in a browser's own radio buttons and tabs. */
const ARROW_GROUPS: Partial<Record<string, string>> = { radio: '[role="radiogroup"]', tab: '[role="tablist"]' };
const ARROW_STEP: Partial<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Moves focus to the next choice in the group. Space or Enter then picks it. */
function moveFocus(from: HTMLElement, role: string, step: number) {
  const group = from.closest(ARROW_GROUPS[role]!);
  if (!group) return false;
  const choices = [...group.querySelectorAll<HTMLElement>(`[role="${role}"]:not([aria-disabled="true"])`)];
  const next = choices[(choices.indexOf(from) + step + choices.length) % choices.length];
  next?.focus();
  return !!next;
}

/**
 * A Pressable that dims slightly while held, for calm, immediate feedback.
 * Drop-in for Pressable; `style` can still be a function of pressed/hovered.
 * On the web, Space presses a checkbox, switch or radio too (as in a browser),
 * and the arrow keys move between radios and tabs.
 */
export function PressScale({
  style,
  children,
  containerStyle,
  disabled,
  feel,
  ...rest
}: Omit<PressableProps, 'style'> & {
  style?: PressStyle;
  /** Style for the outer box, e.g. `{ flex: 1 }` when the button should stretch. */
  containerStyle?: StyleProp<ViewStyle>;
  /** Web, with a mouse: the button leans a few pixels toward the cursor. For a page's main actions. */
  feel?: boolean;
  /** Kept for older callers; pressing now dims instead of shrinking. */
  scaleTo?: number;
  children?: ReactNode | ((state: { pressed: boolean; hovered?: boolean }) => ReactNode);
}) {
  const { scaleTo: _ignored, ...pressable } = rest as typeof rest & { scaleTo?: number };
  const role = pressable.role ?? pressable.accessibilityRole;
  const spaceToggles = Platform.OS === 'web' && !!role && SPACE_ROLES.includes(role);
  // React Native Web leaves Enter on role=link to the browser, but without an href it renders a
  // plain div that the browser never "clicks", so Enter would do nothing.
  const enterFollows = Platform.OS === 'web' && role === 'link' && !(pressable as { href?: string }).href;
  const arrows = Platform.OS === 'web' && !!role && !!ARROW_GROUPS[role];
  const onKeyDown =
    spaceToggles || enterFollows || arrows
      ? (e: { key: string; target: unknown; currentTarget: unknown; preventDefault: () => void }) => {
          if (e.target !== e.currentTarget) return;
          const step = arrows && ARROW_STEP[e.key];
          if (step) {
            if (moveFocus(e.currentTarget as HTMLElement, role!, step)) e.preventDefault();
          } else if (spaceToggles && e.key === ' ') {
            e.preventDefault(); // don't scroll the page
            if (!disabled) pressable.onPress?.(e as never);
          } else if (enterFollows && e.key === 'Enter') {
            e.preventDefault();
            if ((e as { repeat?: boolean }).repeat) return; // holding Enter opens it once
            if (!disabled) pressable.onPress?.(e as never);
          }
        }
      : undefined;
  const { lean, follow } = useLean(!!feel && !disabled);
  const button = (
      <Pressable
        {...pressable}
        {...(onKeyDown && ({ onKeyDown } as object))}
        disabled={disabled}
        style={(state: { pressed: boolean; hovered?: boolean }) => [
          styles.pressable,
          typeof style === 'function' ? style(state) : style,
          state.pressed && !disabled && styles.pressed,
        ]}>
        {children}
      </Pressable>
  );
  return (
    <View style={containerStyle}>
      {feel ? (
        <View {...follow}>
          <Animated.View style={lean}>{button}</Animated.View>
        </View>
      ) : (
        button
      )}
    </View>
  );
}

/** How far a button leans toward the cursor, sideways and up or down. */
const LEAN = { x: 4, y: 3 };

/** `follow` goes on a box that stays put, `lean` on the button inside it. */
function useLean(on: boolean) {
  const still = useReducedMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const lean = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }] }));
  if (Platform.OS !== 'web' || !on || still) return { lean, follow: {} };
  const moveTo = (nextX: number, nextY: number) => {
    x.set(withTiming(nextX, TIMING(Motion.lift)));
    y.set(withTiming(nextY, TIMING(Motion.lift)));
  };
  const follow = {
    onPointerMove: (e: { nativeEvent: PointerEvent; currentTarget: unknown }) => {
      if (e.nativeEvent.pointerType !== 'mouse') return;
      const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const across = (e.nativeEvent.clientX - box.left) / box.width - 0.5;
      const down = (e.nativeEvent.clientY - box.top) / box.height - 0.5;
      moveTo(across * 2 * LEAN.x, down * 2 * LEAN.y);
    },
    onPointerLeave: () => moveTo(0, 0),
  };
  return { lean, follow: follow as object };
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
      x.set(withTiming(frame.x, TIMING(Motion.sheet)));
      width.set(withTiming(frame.width, TIMING(Motion.sheet)));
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
 * Content that fades in, drifting a few pixels from the side when it first appears. Render it with a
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
    progress.set(withTiming(1, TIMING(Motion.sheet)));
  }, [progress]);
  const offset = from === 'right' ? 8 : -8;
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

/** Content that slides open under the row that owns it, and shut again. Closed, it isn't on the page at all. */
export function Expand({ open, children }: { open: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(open);
  const height = useSharedValue(0);
  const progress = useSharedValue(open ? 1 : 0);
  if (open && !shown) setShown(true);
  useEffect(() => {
    progress.set(withTiming(open ? 1 : 0, TIMING(Motion.expand)));
    if (open) return;
    const gone = setTimeout(() => setShown(false), Motion.expand);
    return () => clearTimeout(gone);
  }, [open, progress]);
  // Fully open it takes its own height, so what's inside can still grow (an error, say).
  const animated = useAnimatedStyle(() => ({
    height: progress.get() === 1 ? 'auto' : height.get() * progress.get(),
    opacity: progress.get(),
  }));
  if (!shown) return null;
  return (
    <Animated.View style={[styles.expand, animated]}>
      <View style={styles.expandInner} onLayout={(e) => height.set(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
}

/** A small arrow that turns when a section opens. */
export function Chevron({ open, color }: { open: boolean; color: string }) {
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.set(withTiming(open ? 1 : 0, TIMING(Motion.menu)));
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
  pressable: Platform.OS === 'web' ? ({ transitionProperty: 'background-color, border-color, color, opacity, box-shadow', transitionDuration: `${Motion.press}ms`, transitionTimingFunction: 'ease-out' } as ViewStyle) : {},
  pressed: { opacity: 0.82 },
  highlight: { position: 'absolute', top: Spacing.one, bottom: Spacing.one, left: 0 },
  /** Blocks inside a tab (a search box, a calendar bar, a grid) never touch. */
  panel: { gap: Spacing.five },
  // The focus halo of a text box reaches 4 past it, so the clipping edge sits that far out.
  expand: { overflow: 'hidden', margin: -Spacing.one },
  expandInner: { flexShrink: 0, padding: Spacing.one },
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
