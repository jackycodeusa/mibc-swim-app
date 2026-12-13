import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/** The link in the QR code: opens the parent's app straight to this lesson's sign screen. */
export function signLink(recordId: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}/family/sign-lesson?recordId=${encodeURIComponent(recordId)}`;
  }
  return Linking.createURL('/family/sign-lesson', { queryParams: { recordId } });
}
