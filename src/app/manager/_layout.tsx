import { Stack } from 'expo-router';

import { ProfileMenu } from '@/components/profile-menu';

/** Manager view. Owned by the manager teammate: add screens inside src/app/manager/. */
export default function ManagerLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Manager', headerRight: () => <ProfileMenu /> }} />
      <Stack.Screen name="add-instructor" options={{ title: 'Add an instructor', presentation: 'modal' }} />
    </Stack>
  );
}
