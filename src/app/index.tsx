import { router } from 'expo-router';

import { Button, Card, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';

/**
 * Temporary role picker. Real sign-in (member ID for families, staff
 * username/password for instructors and managers) replaces this later.
 */
export default function RolePicker() {
  return (
    <Screen>
      <ThemedText type="subtitle">Who are you?</ThemedText>
      <ThemedText themeColor="textSecondary">
        Starter app with fictional sample data. Pick a role to open its view.
      </ThemedText>
      <Section title="Roles">
        <Card>
          <ThemedText type="smallBold">Family</ThemedText>
          <ThemedText type="small">Request lessons and see their status.</ThemedText>
          <Button title="Open family view" onPress={() => router.push('/family')} />
        </Card>
        <Card>
          <ThemedText type="smallBold">Instructor</ThemedText>
          <ThemedText type="small">Open time slots and see requests.</ThemedText>
          <Button title="Open instructor view" onPress={() => router.push('/instructor')} />
        </Card>
        <Card>
          <ThemedText type="smallBold">Manager</ThemedText>
          <ThemedText type="small">Approve or deny incoming requests.</ThemedText>
          <Button title="Open manager view" onPress={() => router.push('/manager')} />
        </Card>
      </Section>
    </Screen>
  );
}
