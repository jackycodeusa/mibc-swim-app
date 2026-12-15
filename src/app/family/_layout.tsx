import { Stack } from 'expo-router';

import { HeaderActions } from '@/components/header-actions';
import { MenuButton, SidebarProvider } from '@/components/sidebar';
import { useStackOptions } from '@/components/stack-options';
import { FAMILY_SECTIONS, sectionTitle, useFamilyNav, type FamilySection } from '@/features/navigation/role-nav';

/** Family view. The sidebar opens each part of it; add screens inside src/app/family/. */
export default function FamilyLayout() {
  const stackOptions = useStackOptions();
  const groups = useFamilyNav();
  return (
    <SidebarProvider home="/family" groups={groups} defaultSection="home">
      <Stack screenOptions={stackOptions}>
        <Stack.Screen
          name="index"
          options={({ route }) => ({
            title: sectionTitle(FAMILY_SECTIONS, (route.params as { section?: FamilySection })?.section ?? 'home'),
            headerLeft: () => <MenuButton />,
            headerRight: () => <HeaderActions />,
          })}
        />
        <Stack.Screen name="student" options={{ title: "Student's details", headerRight: () => <HeaderActions /> }} />
        <Stack.Screen name="checkout" options={{ title: 'Book a lesson' }} />
        <Stack.Screen name="sign-lesson" options={{ title: 'Lesson record' }} />
      </Stack>
    </SidebarProvider>
  );
}
