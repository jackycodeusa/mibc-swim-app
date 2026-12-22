import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Screen, Section } from '@/components/basics';
import { Fact, Segmented, type Option } from '@/components/controls';
import { HoldToConfirm } from '@/components/hold-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { ChangePassword } from '@/features/auth/change-password';
import { deleteAccount, signOut, useSession } from '@/features/auth/session';
import { ContactLink } from '@/features/legal/legal-page';
import { setAppearance, useAppearance, type AppearanceSetting } from '@/features/settings/appearance';

const ROLE_LABEL = { family: 'Family', instructor: 'Instructor', manager: 'Manager' } as const;

const APPEARANCE: Option<AppearanceSetting>[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Auto' },
];

/**
 * Settings, from the profile menu and the sidebar. Account details, Password, Appearance
 * (light, dark, or matching the device), and
 * Delete account (kept here so it isn't in the everyday menu). Deleting
 * happens right inside the app, as the App Store requires.
 */
export default function Settings() {
  const session = useSession();
  const appearance = useAppearance();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!session) return null;

  async function removeAccount() {
    if (busy) return;
    setError(undefined);
    setBusy(true);
    try {
      // The button was held down, which stands in for typing DELETE.
      await deleteAccount('DELETE');
      router.replace('/');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Screen narrow>
      <Section title="Your account">
        <Card>
          <View style={styles.facts}>
            <Fact label="Name" value={session.displayName} />
            <Fact label="Account" value={ROLE_LABEL[session.role]} />
            {session.memberId && <Fact label="Member ID" value={session.memberId} />}
          </View>
          <View style={styles.actions}>
            <Button
              title={session.role === 'family' ? 'Edit family and swimmers' : session.role === 'instructor' ? 'Edit profile and availability' : 'Edit my profile'}
              variant="secondary"
              onPress={() => router.push('/setup')}
            />
            <Button title="Sign out" variant="secondary" onPress={signOut} />
          </View>
        </Card>
      </Section>

      <Section title="Password">
        <Card>
          <ChangePassword />
        </Card>
      </Section>

      <Section title="Appearance">
        <Card>
          <Segmented options={APPEARANCE} value={appearance} onChange={setAppearance} />
          <ThemedText type="small" themeColor="textSecondary">
            Auto matches this device’s light or dark setting. Your choice is saved on this device.
          </ThemedText>
        </Card>
      </Section>

      <Section title="Delete account">
        <Card>
          <ThemedText style={styles.text}>
            {session.role === 'family'
              ? 'This removes your sign-in, contact details and swimmers’ details, and cancels requests that aren’t booked yet. Paid lesson records stay with the club without your names.'
              : 'This removes your sign-in and profile details. Past lesson records stay with the club.'}{' '}
            If you change your mind, a manager can restore it for 30 days; after that it’s gone for good.
          </ThemedText>
          <HoldToConfirm title={busy ? 'Deleting…' : 'Delete my account'} onConfirm={removeAccount} />
          {error && (
            <ThemedText role="alert" type="small" themeColor="danger" style={styles.error}>
              {error}
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary" style={styles.alt}>
            Can’t hold the button? <ContactLink capital subject="Account deletion request" /> and we’ll delete it for you.
          </ThemedText>
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  facts: { gap: Spacing.one, marginBottom: Spacing.three },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  text: { marginBottom: Spacing.three },
  alt: { marginTop: Spacing.three },
  error: { marginTop: Spacing.two },
});
