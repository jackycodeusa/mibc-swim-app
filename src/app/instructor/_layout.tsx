import { Stack } from 'expo-router';

import { SignOutButton } from '@/components/sign-out-button';

/** Instructor view. Owned by the instructor teammate: add screens inside src/app/instructor/. */
export default function InstructorLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Instructor', headerRight: () => <SignOutButton /> }} />
      <Stack.Screen name="slot-editor" options={{ title: 'New one-time slot', presentation: 'modal' }} />
    </Stack>
  );
}
