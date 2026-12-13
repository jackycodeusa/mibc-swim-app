import { Stack } from 'expo-router';

import { ProfileMenu } from '@/components/profile-menu';
import { useStackOptions } from '@/components/stack-options';

/** Family view. Owned by the family teammate: add screens inside src/app/family/. */
export default function FamilyLayout() {
  const stackOptions = useStackOptions();
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ title: 'Family', headerRight: () => <ProfileMenu /> }} />
      <Stack.Screen name="student" options={{ title: "Student's details", headerRight: () => <ProfileMenu /> }} />
      <Stack.Screen name="checkout" options={{ title: 'Pay and book' }} />
      <Stack.Screen name="sign-lesson" options={{ title: 'Lesson record' }} />
    </Stack>
  );
}
