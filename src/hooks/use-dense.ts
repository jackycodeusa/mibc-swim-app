import { Platform, useWindowDimensions } from 'react-native';

/** From this window width (web only) the sidebar docks and controls shrink to mouse size. */
const DESKTOP_WIDTH = 1024;

/** True in a computer-size browser window, where a mouse can hit smaller controls than a thumb. */
export function useDense() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= DESKTOP_WIDTH;
}

/** Height of buttons and one-line inputs: 44 for a thumb, 36 for a mouse. */
export function useControlHeight() {
  return useDense() ? 36 : 44;
}
