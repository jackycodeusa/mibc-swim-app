import { useEffect, useRef, useState, type ComponentRef } from 'react';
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

/** Web only. Read straight from the page, so the pop-up's first frame is already in place. */
function frameOf(view: unknown): Frame | undefined {
  if (Platform.OS !== 'web' || !view) return undefined;
  const { left, top, width, height } = (view as Element).getBoundingClientRect();
  return { x: left, y: top, width, height };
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
  const measure = () => setFrame(frameOf(ref.current));
  // Follow the field when the window is resized with the pop-up open.
  const placed = !!frame;
  useEffect(() => {
    if (!placed) return;
    let settled: ReturnType<typeof setTimeout>;
    // Once the page has settled: the sidebar may come or go at the new size.
    const again = () => {
      clearTimeout(settled);
      settled = setTimeout(() => setFrame(frameOf(ref.current)), 150);
    };
    window.addEventListener('resize', again);
    return () => {
      clearTimeout(settled);
      window.removeEventListener('resize', again);
    };
  }, [placed]);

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
