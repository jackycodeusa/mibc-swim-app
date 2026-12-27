import { useEffect } from 'react';
import { AccessibilityInfo, Platform, type StyleProp, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';

/** Red text saying what went wrong. Screen readers read it out as soon as it appears, on the web and on phones. */
export function AlertText({ children, id, style }: { children: string; id?: string; style?: StyleProp<TextStyle> }) {
  useEffect(() => {
    // The web and Android announce it through role and aria-live. iPhones have to be told.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(children);
  }, [children]);
  return (
    <ThemedText id={id} role="alert" aria-live="assertive" type="small" themeColor="danger" style={style}>
      {children}
    </ThemedText>
  );
}
