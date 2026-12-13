import { Stack } from 'expo-router';

import { ProfileMenu } from '@/components/profile-menu';

/** Instructor view. Owned by the instructor teammate: add screens inside src/app/instructor/. */
export default function InstructorLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Instructor', headerRight: () => <ProfileMenu /> }} />
      <Stack.Screen name="slot-editor" options={{ title: 'New one-time slot', presentation: 'modal' }} />
      <Stack.Screen name="lesson-record" options={{ title: 'Lesson record' }} />
    </Stack>
  );
}
