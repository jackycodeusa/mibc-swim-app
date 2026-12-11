import { Stack } from 'expo-router';

import { SignOutButton } from '@/components/sign-out-button';

/** Manager view. Owned by the manager teammate: add screens inside src/app/manager/. */
export default function ManagerLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Manager', headerRight: () => <SignOutButton /> }} />
    </Stack>
  );
}
