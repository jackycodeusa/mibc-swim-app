import { BlurView } from 'expo-blur';
import { useId } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { useScheme } from '@/features/settings/appearance';
import { useTheme } from '@/hooks/use-theme';

/** Android draws no blur, so its glass is nearly solid there. */
const ANDROID_SOLID = 0.96;

/** The attribute src/global.css looks for, to make glass solid for people who ask for less transparency. */
const GLASS_MARK = Platform.OS === 'web' ? { dataSet: { glass: 'true' } } : {};

const WEB_BLUR = { backdropFilter: 'blur(24px) saturate(160%)' } as unknown as ViewStyle;

/**
 * The frosted backing of a pane that floats over other things: the top bar,
 * the sidebar, menus and sheets. Put it first inside the pane, and leave the
 * pane's own background out. Boxes on the page don't need it: there is only
 * soft light behind them, so `theme.glass` alone looks the same and is free.
 */
export function GlassLayer() {
  const theme = useTheme();
  const scheme = useScheme();
  if (Platform.OS === 'web') {
    return <View {...GLASS_MARK} pointerEvents="none" style={[StyleSheet.absoluteFill, WEB_BLUR, { backgroundColor: theme.glassThick }]} />;
  }
  if (Platform.OS === 'android') {
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.background, opacity: ANDROID_SOLID }]} />;
  }
  return (
    // iPhone turns the blur solid by itself under Settings > Accessibility > Reduce Transparency.
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <BlurView tint={scheme} intensity={64} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.glassThick }]} />
    </View>
  );
}

/**
 * Pool light falling on the page: club blue from the top corner, water from
 * the bottom one. It stays put while the page scrolls, so the glass cards move
 * through it.
 */
export function AmbientLight() {
  const theme = useTheme();
  const id = useSvgId();
  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          {(['glowTop', 'glowSide'] as const).map((glow) => (
            <RadialGradient key={glow} id={`${id}${glow}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={theme[glow]} stopOpacity={0.9} />
              <Stop offset="0.5" stopColor={theme[glow]} stopOpacity={0.4} />
              <Stop offset="1" stopColor={theme[glow]} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        <Ellipse cx="88%" cy="8%" rx="64%" ry="56%" fill={`url(#${id}glowTop)`} />
        <Ellipse cx="4%" cy="92%" rx="56%" ry="52%" fill={`url(#${id}glowSide)`} />
      </Svg>
    </View>
  );
}

/** An id for this drawing's gradients, so two drawings on a page don't share them. */
export function useSvgId() {
  return `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}
