import { Newsreader_400Regular, useFonts } from '@expo-google-fonts/newsreader';
import { Platform, type TextStyle } from 'react-native';

/**
 * The club's serif, used in exactly two places: the home greeting and the
 * sign-in title. Everything else is the system sans. Until the font file has
 * loaded (or if it never does), Georgia stands in on the web and the system
 * serif on iPhone, so nothing waits on it.
 */
export function useDisplayFont(): TextStyle {
  const [loaded] = useFonts({ Newsreader: Newsreader_400Regular });
  if (Platform.OS === 'web') {
    return { fontFamily: `${loaded ? 'Newsreader, ' : ''}Georgia, 'Times New Roman', serif`, fontWeight: 400 };
  }
  return { fontFamily: loaded ? 'Newsreader' : Platform.OS === 'ios' ? 'Georgia' : 'serif', fontWeight: 400 };
}
