import { useRef, useState, type ComponentRef } from 'react';
import { Platform, useWindowDimensions, View, type ViewStyle } from 'react-native';

const GAP = 4;
const EDGE = 16;
/** Less room than this under a field, and its list opens above instead (when there is more room there). */
const ROOM = 320;

interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Opens a pop-up right under the field it belongs to, on a computer. On a
 * phone (and in the app) `style` is undefined and the pop-up stays centred.
 * Put `ref` on a View around the field and call `measure` when it's pressed.
 */
export function useAnchor(popupWidth: number) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [frame, setFrame] = useState<Frame>();
  const { width, height } = useWindowDimensions();
  const measure = () => ref.current?.measureInWindow((x, y, w, h) => setFrame({ x, y, width: w, height: h }));

  let style: ViewStyle | undefined;
  if (Platform.OS === 'web' && width >= 600 && frame) {
    const below = height - frame.y - frame.height - GAP - EDGE;
    const above = frame.y - GAP - EDGE;
    const up = below < ROOM && above > below;
    const w = Math.max(popupWidth, frame.width);
    style = {
      position: 'absolute',
      width: w,
      left: Math.max(EDGE, Math.min(frame.x, width - w - EDGE)),
      maxHeight: Math.min(480, up ? above : below),
      ...(up ? { bottom: height - frame.y + GAP } : { top: frame.y + frame.height + GAP }),
    };
  }
  return { ref, measure, style };
}
