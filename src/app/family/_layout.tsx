import { Stack } from 'expo-router';

import { ProfileMenu } from '@/components/profile-menu';

/** Family view. Owned by the family teammate: add screens inside src/app/family/. */
export default function FamilyLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Family', headerRight: () => <ProfileMenu /> }} />
      <Stack.Screen name="student" options={{ title: "Student's details", headerRight: () => <ProfileMenu /> }} />
      <Stack.Screen name="checkout" options={{ title: 'Pay and book' }} />
      <Stack.Screen name="sign-lesson" options={{ title: 'Lesson record' }} />
    </Stack>
  );
}
