import { Stack } from 'expo-router';

import { HeaderActions } from '@/components/header-actions';
import { homeWhenNoHistory } from '@/components/home-link';
import { MenuButton, SidebarProvider } from '@/components/sidebar';
import { useStackOptions } from '@/components/stack-options';
import { MANAGER_SECTIONS, sectionTitle, useManagerNav, type ManagerSection } from '@/features/navigation/role-nav';

/** Manager view. The sidebar opens everything a manager can see; add screens inside src/app/manager/. */
export default function ManagerLayout() {
  const stackOptions = useStackOptions();
  const groups = useManagerNav();
  return (
    <SidebarProvider home="/manager" groups={groups} defaultSection="requests">
      <Stack screenOptions={stackOptions}>
        <Stack.Screen
          name="index"
          options={({ route }) => ({
            title: sectionTitle(MANAGER_SECTIONS, (route.params as { section?: ManagerSection })?.section ?? 'requests'),
            headerLeft: () => <MenuButton />,
            headerRight: () => <HeaderActions />,
          })}
        />
        <Stack.Screen name="add-instructor" options={(p) => ({ title: 'Add an instructor', presentation: 'modal', ...homeWhenNoHistory('/manager?section=staff')(p) })} />
        <Stack.Screen name="add-manager" options={(p) => ({ title: 'Add a manager', presentation: 'modal', ...homeWhenNoHistory('/manager?section=staff')(p) })} />
      </Stack>
    </SidebarProvider>
  );
}
