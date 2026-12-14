import { Stack } from 'expo-router';

import { HeaderActions } from '@/components/header-actions';
import { MenuButton, SidebarProvider } from '@/components/sidebar';
import { useStackOptions } from '@/components/stack-options';
import { INSTRUCTOR_SECTIONS, sectionTitle, useInstructorNav, type InstructorSection } from '@/features/navigation/role-nav';

/** Instructor view. The sidebar opens each part of it; add screens inside src/app/instructor/. */
export default function InstructorLayout() {
  const stackOptions = useStackOptions();
  const groups = useInstructorNav();
  return (
    <SidebarProvider home="/instructor" groups={groups} defaultSection="schedule">
      <Stack screenOptions={stackOptions}>
        <Stack.Screen
          name="index"
          options={({ route }) => ({
            title: sectionTitle(INSTRUCTOR_SECTIONS, (route.params as { section?: InstructorSection })?.section ?? 'schedule'),
            headerLeft: () => <MenuButton />,
            headerRight: () => <HeaderActions />,
          })}
        />
        <Stack.Screen name="slot-editor" options={{ title: 'New one-time slot', presentation: 'modal' }} />
        <Stack.Screen name="lesson-record" options={{ title: 'Lesson slip' }} />
      </Stack>
    </SidebarProvider>
  );
}
