import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing } from '@/constants/theme';


/** Signatures are stored in a 300 x 120 box, whatever the screen size. */
const BOX_W = 300;
const BOX_H = 120;

/**
 * Sign with a finger (phone) or the mouse (computer). Calls onChange with the
 * drawing as SVG path data, or '' when cleared.
 */
export function SignaturePad({ onChange }: { onChange: (path: string) => void }) {
  // Paper and ink, in dark mode too.
  const theme = Colors.light;
  const [path, setPath] = useState('');
  const width = useRef(BOX_W);
  const current = useRef('');

  const point = (x: number, y: number) => {
    const s = BOX_W / width.current;
    const px = Math.max(0, Math.min(BOX_W, x * s));
    const py = Math.max(0, Math.min(BOX_H, y * s));
    return `${px.toFixed(1)} ${py.toFixed(1)}`;
  };

  // Touch (and mouse, on the web) handlers for the drawing box.
  const handlers = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    // Keep the page from scrolling while signing.
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      const { locationX, locationY } = e.nativeEvent;
      current.current += `${current.current ? ' ' : ''}M ${point(locationX, locationY)} l 0.1 0.1`;
      setPath(current.current);
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const { locationX, locationY } = e.nativeEvent;
      current.current += ` L ${point(locationX, locationY)}`;
      setPath(current.current);
    },
    onResponderRelease: () => onChange(current.current),
    onResponderTerminate: () => onChange(current.current),
  };

  function clear() {
    current.current = '';
    setPath('');
    onChange('');
  }

  return (
    <View style={styles.wrap}>
      <View
        onLayout={(e: LayoutChangeEvent) => (width.current = e.nativeEvent.layout.width || BOX_W)}
        style={[styles.box, { borderColor: theme.inputBorder, backgroundColor: theme.background }]}
        role="img"
        accessibilityLabel="Signature box, for signing with a finger or the mouse"
        {...handlers}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${BOX_W} ${BOX_H}`}>
            <Path d={`M 16 ${BOX_H - 26} L ${BOX_W - 16} ${BOX_H - 26}`} stroke={theme.backgroundSelected} strokeWidth={1} />
            {path ? (
              <Path d={path} stroke={theme.text} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            ) : null}
          </Svg>
          {!path && (
            <ThemedText type="small" style={[styles.hint, { color: theme.textSecondary }]}>
              Sign here
            </ThemedText>
          )}
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={clear} hitSlop={8} style={styles.clear} disabled={!path}>
        <ThemedText type="small" style={{ color: path ? theme.link : theme.textSecondary }}>
          Clear
        </ThemedText>
      </Pressable>
    </View>
  );
}

/** The same box with a signature already in it, made from the typed name. */
export function SignaturePreview({ path }: { path: string }) {
  const theme = Colors.light;
  return (
    <View aria-hidden style={[styles.box, { borderColor: theme.inputBorder, backgroundColor: theme.background }]}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${BOX_W} ${BOX_H}`}>
        <Path d={`M 16 ${BOX_H - 26} L ${BOX_W - 16} ${BOX_H - 26}`} stroke={theme.backgroundSelected} strokeWidth={1} />
        {!!path && <Path d={path} stroke={theme.text} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one },
  box: {
    width: '100%',
    maxWidth: 520,
    aspectRatio: BOX_W / BOX_H,
    borderWidth: 1,
    borderRadius: Radius.input,
    overflow: 'hidden',
    // Web: stop the browser from scrolling or selecting text while signing.
    touchAction: 'none',
    userSelect: 'none',
  } as object,
  hint: { position: 'absolute', left: 18, bottom: 30 },
  clear: { alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center' },
});
