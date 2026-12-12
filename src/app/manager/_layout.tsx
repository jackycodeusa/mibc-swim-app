import { Stack } from 'expo-router';

import { ProfileMenu } from '@/components/profile-menu';
import { useStackOptions } from '@/components/stack-options';

/** Manager view. Owned by the manager teammate: add screens inside src/app/manager/. */
export default function ManagerLayout() {
  const stackOptions = useStackOptions();
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: 'Manager', headerRight: () => <ProfileMenu /> }} />
      <Stack.Screen name="add-instructor" options={{ title: 'Add an instructor', presentation: 'modal' }} />
    </Stack>
  );
}
