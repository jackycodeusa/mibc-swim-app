import { Stack } from 'expo-router';

/** Manager view. Owned by the manager teammate: add screens inside src/app/manager/. */
export default function ManagerLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Manager' }} />
    </Stack>
  );
}
