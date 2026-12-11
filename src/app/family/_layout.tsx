import { Stack } from 'expo-router';

import { SignOutButton } from '@/components/sign-out-button';

/** Family view. Owned by the family teammate: add screens inside src/app/family/. */
export default function FamilyLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Family', headerRight: () => <SignOutButton /> }} />
    </Stack>
  );
}
