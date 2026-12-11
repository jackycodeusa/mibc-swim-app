import { Stack } from 'expo-router';

import { useFamilySession } from '@/features/family/family-session';

/**
 * Family view. Owned by the family teammate: add screens inside src/app/family/.
 * Until a family signs in, only the login screen is reachable.
 */
export default function FamilyLayout() {
  const signedIn = useFamilySession() !== null;
  return (
    <Stack>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="index" options={{ title: 'Family' }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ title: 'Family sign in' }} />
      </Stack.Protected>
    </Stack>
  );
}
