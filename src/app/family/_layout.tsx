import { Stack } from 'expo-router';

import { HeaderActions } from '@/components/header-actions';
import { homeWhenNoHistory } from '@/components/home-link';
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
        <Stack.Screen name="student" options={(p) => ({ title: 'Swimmer’s details', headerRight: () => <HeaderActions />, ...homeWhenNoHistory('/family?section=swimmers')(p) })} />
        <Stack.Screen name="checkout" options={(p) => ({ title: 'Book a lesson', ...homeWhenNoHistory('/family?section=requests')(p) })} />
        <Stack.Screen name="sign-lesson" options={(p) => ({ title: 'Lesson record', headerRight: () => <HeaderActions />, ...homeWhenNoHistory('/family?section=to-sign')(p) })} />
      </Stack>
    </SidebarProvider>
  );
}
