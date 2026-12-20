import { router } from 'expo-router';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button, Card, Screen, Section } from '@/components/basics';
import { Fact } from '@/components/controls';
import { HoldToConfirm } from '@/components/hold-button';
import { ThemedText } from '@/components/themed-text';
import { contactMailto } from '@/constants/club';
import { Spacing } from '@/constants/theme';
import { signOut, useSession } from '@/features/auth/session';
import { ContactLink } from '@/features/legal/legal-page';

const ROLE_LABEL = { family: 'Family', instructor: 'Instructor', manager: 'Manager' } as const;

/**
 * Settings, from the profile menu and the sidebar. Account details, and the
 * request to delete the account, kept here so it isn't in the everyday menu.
 */
export default function Settings() {
  const session = useSession();
  if (!session) return null;

  function requestDeletion() {
    if (!session) return;
    const mail = contactMailto(
      'Account deletion request',
      `Please delete my MIBC Swim account${session.memberId ? ` (member ID ${session.memberId})` : ''} and the information in it.\n\nName: ${session.displayName}`,
    );
    // On the web, open the email app in place: some browsers block a new
    // window opened this long after the press started.
    if (Platform.OS === 'web') window.location.href = mail;
    else Linking.openURL(mail);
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

      <Section title="Delete account">
        <Card>
          <ThemedText style={styles.text}>
            This sends the club an email asking to delete your account
            {session.role === 'family' ? ' and your swimmers’ details' : ''}. The club replies within 30 days.
          </ThemedText>
          <HoldToConfirm title="Request account deletion" onConfirm={requestDeletion} />
          <ThemedText type="small" themeColor="textSecondary" style={styles.alt}>
            Or email <ContactLink subject="Account deletion request" /> and ask us to delete your account.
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
});
