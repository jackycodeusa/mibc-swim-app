import { createContext, useContext, useEffect, type ComponentRef, type RefObject } from 'react';
import { Keyboard, Platform, type View } from 'react-native';

export type ViewRef = ComponentRef<typeof View>;

/** Scrolls the page so the given view sits at the top. Screen provides it. */
export const RevealContext = createContext<(view: ViewRef | null) => void>(() => {});

/**
 * In the iPhone and Android app, scroll `ref` to the top of the page while
 * `on` is true: once when it opens, and again once the keyboard is up. The
 * phone only keeps the text box clear of the keyboard, not what opens under it.
 */
export function useReveal(ref: RefObject<ViewRef | null>, on: boolean) {
  const reveal = useContext(RevealContext);
  useEffect(() => {
    if (!on || Platform.OS === 'web') return;
    const run = () => reveal(ref.current);
    // Wait for the new content to be laid out.
    const timer = setTimeout(run, 100);
    const shown = Keyboard.addListener('keyboardDidShow', run);
    return () => {
      clearTimeout(timer);
      shown.remove();
    };
  }, [on, ref, reveal]);
}
