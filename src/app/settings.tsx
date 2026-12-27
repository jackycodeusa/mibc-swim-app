import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { Button, Screen, Section } from '@/components/basics';
import { HoldToConfirm } from '@/components/hold-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { deleteAccount, signOut, useSession } from '@/features/auth/session';
import { ContactLink } from '@/features/legal/legal-page';
import { ErrorText } from '@/features/manager/field';
import { useProfilePhotos } from '@/features/profile/photo';
import { PasswordRow } from '@/features/settings/password-row';
import { SettingsPanel, SettingsRow } from '@/features/settings/settings-list';
import { ThemePicker } from '@/features/settings/theme-picker';

const ROLE_LABEL = { family: 'Family', instructor: 'Instructor', manager: 'Manager' } as const;

/**
 * Settings, from the profile menu and the sidebar: account, sign-in,
 * appearance and deleting the account. Each part's name sits beside its rows
 * on a computer and above them on a phone. Deleting happens right inside the
 * app, as the App Store requires.
 */
export default function Settings() {
  const session = useSession();
  const photos = useProfilePhotos();
  /** The delete warning is open. */
  const [leaving, setLeaving] = useState(false);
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

  const profile = {
    family: { title: 'Family and swimmers', detail: 'Contact details, swimmers and the times that suit you.' },
    instructor: { title: 'Profile and availability', detail: 'What families see, who you teach and when.' },
    manager: { title: 'Profile', detail: 'Your name, contact details and picture.' },
  }[session.role];

  return (
    <Screen form>
      <View style={styles.person}>
        <Avatar photo={photos[session.accountId]} size={64} name={session.displayName} label="Your profile picture" />
        <View style={styles.who}>
          <ThemedText role="heading" aria-level={2} style={Type.h1}>
            {session.displayName}
          </ThemedText>
          <ThemedText themeColor="textSecondary">{ROLE_LABEL[session.role]} account</ThemedText>
        </View>
      </View>

      <Section aside title="Account" hint="Who you are at the club.">
        <SettingsPanel>
          {session.memberId && <SettingsRow title="Member ID" value={session.memberId} />}
          {session.email && <SettingsRow title="Email" value={session.email} />}
          <SettingsRow {...profile} action={<Button title="Edit" accessibilityLabel={`Edit ${profile.title.toLowerCase()}`} variant="secondary" onPress={() => router.push('/setup')} />} />
        </SettingsPanel>
      </Section>

      <Section aside title="Sign-in" hint="Your password and this device.">
        <SettingsPanel>
          <PasswordRow />
          <SettingsRow title="Sign out" detail="You’ll need your member ID and password to come back." action={<Button title="Sign out" variant="secondary" onPress={signOut} />} />
        </SettingsPanel>
      </Section>

      <Section aside title="Appearance" hint="Saved on this device. Auto follows the device’s own setting.">
        <ThemePicker />
      </Section>

      <Section aside title="Delete account" hint="A manager can restore it for 30 days.">
        <SettingsPanel>
          <SettingsRow
            title="Delete my account"
            detail={session.role === 'family' ? 'Removes your sign-in, contact details and swimmers.' : 'Removes your sign-in and profile details.'}
            open={leaving}
            action={
              <Button
                title={leaving ? 'Keep my account' : 'Delete account…'}
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  setError(undefined);
                  setLeaving(!leaving);
                }}
              />
            }
            more={
              <View style={styles.leaving}>
                <ThemedText type="small">
                  {session.role === 'family'
                    ? 'Requests that aren’t booked yet are cancelled. Paid lesson records stay with the club without your names.'
                    : 'Past lesson records stay with the club.'}{' '}
                  After 30 days it’s gone for good.
                </ThemedText>
                <HoldToConfirm title={busy ? 'Deleting…' : 'Delete my account'} onConfirm={removeAccount} />
                <ErrorText>{error}</ErrorText>
                <ThemedText type="small" themeColor="textSecondary">
                  Can’t hold the button? <ContactLink capital subject="Account deletion request" /> and we’ll delete it for you.
                </ThemedText>
              </View>
            }
          />
        </SettingsPanel>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  person: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  who: { flex: 1, minWidth: 0 },
  leaving: { gap: Spacing.three },
});
