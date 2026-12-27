import { useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useSvgId } from '@/components/glass';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BRAND_NAVY } from '@/constants/club';
import { BorderWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useDense } from '@/hooks/use-dense';

/** Water at the surface, where the light comes in, and further down. */
const SURFACE = '#33408F';
const DEEP = '#20235F';
const LIGHT = '#9CCBFF';
const WHITE = '#FFFFFF';
/** Quiet white text: at least 4.5:1 on the lightest water it sits on. */
const ON_WATER = 'rgba(255, 255, 255, 0.92)';

/** How far the waves at the bottom rise and fall. */
const SWELL = Spacing.one;
/** Below this width the hero stacks and its headline is a size smaller. */
const NARROW = 720;

/**
 * The full width opening of a role's first page: club-navy water with a
 * little light in it, the one line that matters most, the main action, and
 * (in `panel`) the next thing coming up on a pane of glass. Pass it to a
 * Screen's `hero`, which runs it edge to edge and up behind the top bar where there is one.
 */
export function Hero({
  title,
  subtitle,
  action,
  panel,
}: {
  title: string;
  subtitle?: string;
  action?: { label: string; onPress: () => void };
  panel?: ReactNode;
}) {
  const docked = useDense();
  const narrow = useWindowDimensions().width < NARROW;
  return (
    <View style={[styles.content, docked && styles.contentDocked, narrow && styles.contentNarrow]}>
      <View style={[styles.words, !narrow && styles.wordsWide]}>
        <View style={styles.lines}>
          <ThemedText role="heading" aria-level={docked ? 1 : 2} style={[narrow ? Type.h1 : Type.display, styles.title]}>
            {title}
          </ThemedText>
          {subtitle && <ThemedText style={styles.subtitle}>{subtitle}</ThemedText>}
        </View>
        {action && (
          <PressScale
            accessibilityRole="button"
            onPress={action.onPress}
            containerStyle={styles.actionBox}
            style={({ hovered }) => [styles.action, hovered && styles.actionHover]}>
            <ThemedText style={styles.actionText}>{action.label}</ThemedText>
          </PressScale>
        )}
      </View>
      {panel}
    </View>
  );
}

/** What's next, on a pane of glass in the hero: a small label, one big line, then a detail. */
export function HeroPanel({
  label,
  value,
  detail,
  onPress,
}: {
  label: string;
  value: string;
  detail?: string;
  onPress?: () => void;
}) {
  const narrow = useWindowDimensions().width < NARROW;
  const lines = (
    <>
      <ThemedText type="smallBold" style={styles.title}>
        {label}
      </ThemedText>
      <ThemedText style={[Type.h1, styles.title]}>{value}</ThemedText>
      {detail && (
        <ThemedText type="small" style={styles.title}>
          {detail}
        </ThemedText>
      )}
    </>
  );
  const box = narrow ? styles.panelNarrow : styles.panelWide;
  if (!onPress) return <View style={[styles.panel, box]}>{lines}</View>;
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={[label, value, detail].filter(Boolean).join(', ')}
      onPress={onPress}
      containerStyle={box}
      style={({ hovered }) => [styles.panel, hovered && styles.panelHover]}>
      {lines}
    </PressScale>
  );
}

/**
 * The water itself, filling its parent: a deep-to-surface gradient, faint
 * light from the top right, and a gently wavy bottom edge the page shows through. A still drawing, so it costs nothing
 * while the page scrolls.
 */
export function Water() {
  const id = useSvgId();
  const [{ width: w, height: h }, setSize] = useState({ width: 0, height: 0 });
  const src = { x: w * 0.86, y: -h * 0.2 };
  return (
    <View
      pointerEvents="none"
      aria-hidden
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width: Math.ceil(width), height: Math.ceil(height) });
      }}>
      {w > 0 && (
        <Svg width={w} height={h}>
          <Defs>
            <LinearGradient id={`${id}water`} x1="1" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={SURFACE} />
              <Stop offset="0.5" stopColor={BRAND_NAVY} />
              <Stop offset="1" stopColor={DEEP} />
            </LinearGradient>
            <RadialGradient id={`${id}sun`} cx={src.x} cy={0} r={Math.max(w * 0.4, h)} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={LIGHT} stopOpacity={0.24} />
              <Stop offset="0.4" stopColor={LIGHT} stopOpacity={0.08} />
              <Stop offset="1" stopColor={LIGHT} stopOpacity={0} />
            </RadialGradient>
            <LinearGradient id={`${id}ray`} x1="0" y1="0" x2="0" y2={h} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={WHITE} stopOpacity={0.05} />
              <Stop offset="1" stopColor={WHITE} stopOpacity={0} />
            </LinearGradient>
            <ClipPath id={`${id}edge`}>
              <Path d={waves(w, h - SWELL, SWELL, 0, 0)} />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#${id}edge)`}>
            <Rect width={w} height={h} fill={`url(#${id}water)`} />
            <Rect width={w} height={h} fill={`url(#${id}sun)`} />
            {RAYS.map(([from, to], i) => (
              <Path
                key={i}
                d={`M${src.x} ${src.y} L${src.x + from * h} ${h * 1.2} L${src.x + to * h} ${h * 1.2} Z`}
                fill={`url(#${id}ray)`}
              />
            ))}
          </G>
        </Svg>
      )}
    </View>
  );
}

/** Where each ray lands, as [left, right] in hero heights from the light. */
const RAYS = [
  [-2.6, -1.9],
  [-1.2, -0.7],
  [-0.1, 0.4],
];

/** A smooth line of swells across `w`, starting `shift` of the way through one. */
function swells(w: number, y: number, swell: number, shift: number) {
  // Whole swells of about 480, so a phone and a wide screen get the same gentle water.
  const step = w / Math.max(1, Math.round(w / 480)) / 2;
  let x = -shift * step * 2;
  let d = `${x} ${y}`;
  for (let up = true; x < w; up = !up, x += step) {
    const bend = up ? -swell : swell;
    d += ` C${x + step / 3} ${y + bend} ${x + (step * 2) / 3} ${y + bend} ${x + step} ${y}`;
  }
  return { d, end: x };
}

/** Everything above a wavy edge, from `top` down. */
function waves(w: number, y: number, swell: number, shift: number, top: number) {
  const { d, end } = swells(w, y, swell, shift);
  return `M${d} L${end} ${top} L${-w} ${top} Z`;
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: 1160,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.five,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.five,
  },
  /** Lines up with the page under it, beside the docked sidebar. */
  contentDocked: { alignSelf: 'flex-start', paddingHorizontal: Spacing.four, paddingTop: Spacing.two },
  contentNarrow: { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.four, paddingVertical: Spacing.five },
  words: { gap: Spacing.four },
  wordsWide: { flex: 1, minWidth: 0 },
  lines: { gap: Spacing.two },
  title: { color: WHITE },
  subtitle: { color: ON_WATER },
  actionBox: { alignItems: 'flex-start' },
  action: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.button,
    backgroundColor: WHITE,
      },
  actionHover: { backgroundColor: '#E9ECFF' },
  actionText: { ...Type.cardTitle, color: BRAND_NAVY },
  panel: {
    gap: Spacing.one,
    padding: Spacing.four,
    borderRadius: Radius.card,
    borderWidth: BorderWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  panelHover: { backgroundColor: 'rgba(255, 255, 255, 0.14)' },
  panelWide: { minWidth: 320, maxWidth: 440 },
  panelNarrow: { width: '100%' },
});
