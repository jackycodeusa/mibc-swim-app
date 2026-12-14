import { useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';

import { Button, Card, Disclosure, List, ListRow, Section, StatRow, StatTile } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { getClubMembers, saveClubMembers, setClubMemberStatus, type ClubMemberInput } from '@/data/api';
import { useData } from '@/data/use-data';
import { ErrorText, Field } from '@/features/manager/field';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';

/**
 * One line of a pasted list: "member number, last name, first name, email".
 * Commas or tabs (a copy from Excel uses tabs). A header row is skipped.
 */
export function parseMemberList(text: string): ClubMemberInput[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.split(/\t|,/).map((x) => x.trim()))
    .filter((cols) => cols[0] && cols[1] && !/member/i.test(cols[0]))
    .map(([memberId, lastName, firstName, email]) => ({ memberId, lastName, firstName, email }));
}

/**
 * Manager: the club's list of membership numbers. Families can only create
 * an account with an active number on this list (and the matching last name).
 * Paste the list from the club's member system, or add people one at a time.
 */
export function ClubMembersPanel() {
  const theme = useTheme();
  const { data: members } = useData(() => getClubMembers());
  const [search, setSearch] = useState('');
  const [one, setOne] = useState({ memberId: '', lastName: '', firstName: '', email: '' });
  const [pasted, setPasted] = useState('');
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState<string>();
  const { busy, error, run } = useAction();

  const list = members ?? [];
  const q = search.trim().toLowerCase();
  const shown = list.filter(
    (m) => !q || m.memberId.toLowerCase().includes(q) || m.lastName.toLowerCase().includes(q) || (m.firstName ?? '').toLowerCase().includes(q),
  );
  const parsed = parseMemberList(pasted);

  return (
    <View style={styles.wrap}>
      <StatRow>
        <StatTile value={list.length} label="Members on the list" />
        <StatTile value={list.filter((m) => m.status === 'active').length} label="Active" />
        <StatTile value={list.filter((m) => m.registered).length} label="Signed up in the app" />
      </StatRow>
      <ThemedText type="small" themeColor="textSecondary">
        New families sign up with their membership number and last name. Only active numbers on this list work, and each number
        can make one account. Lessons they charge go on that member account.
      </ThemedText>

      <Disclosure title="Add one member">
        <Card>
          <Field label="Membership number" value={one.memberId} autoCapitalize="characters" onChangeText={(memberId) => setOne({ ...one, memberId })} />
          <Field label="Last name" value={one.lastName} onChangeText={(lastName) => setOne({ ...one, lastName })} />
          <Field label="First name (optional)" value={one.firstName} onChangeText={(firstName) => setOne({ ...one, firstName })} />
          <Field label="Email (optional)" value={one.email} autoCapitalize="none" keyboardType="email-address" onChangeText={(email) => setOne({ ...one, email })} />
          <Button
            title={busy === 'one' ? 'Saving…' : 'Add to the list'}
            disabled={!!busy || !one.memberId.trim() || !one.lastName.trim()}
            onPress={async () => {
              if (await run('one', () => saveClubMembers([one]))) {
                setMessage(`Added ${one.memberId.toUpperCase()}.`);
                setOne({ memberId: '', lastName: '', firstName: '', email: '' });
              }
            }}
          />
        </Card>
      </Disclosure>

      <Disclosure title="Paste the club’s member list">
        <Card>
          <ThemedText type="small" themeColor="textSecondary">
            One member per line: membership number, last name, first name, email. Copy the columns straight from Excel.
          </ThemedText>
          <TextInput
            multiline
            value={pasted}
            onChangeText={setPasted}
            placeholder={'10452, Rivera, Sam, sam@example.com\n10453, Nguyen, Alex'}
            placeholderTextColor={theme.textSecondary}
            style={[styles.paste, { color: theme.text, borderColor: theme.backgroundSelected }]}
          />
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <ThemedText type="smallBold">This is the whole list</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Members not in it are marked inactive (never deleted).
              </ThemedText>
            </View>
            <Switch value={replace} onValueChange={setReplace} accessibilityLabel="This is the whole list" />
          </View>
          <Button
            title={busy === 'paste' ? 'Saving…' : `Save ${parsed.length} member${parsed.length === 1 ? '' : 's'}`}
            disabled={!!busy || parsed.length === 0}
            onPress={async () => {
              const n = parsed.length;
              if (await run('paste', () => saveClubMembers(parsed, replace))) {
                setMessage(`Saved ${n} members.`);
                setPasted('');
              }
            }}
          />
        </Card>
      </Disclosure>

      {message && <ThemedText type="small">{message}</ThemedText>}
      <ErrorText>{error}</ErrorText>

      <Section title="Members">
        <Field label="Search by number or name" value={search} onChangeText={setSearch} autoCorrect={false} />
        <List empty={members ? 'No members match.' : 'Loading…'}>
          {shown.slice(0, 200).map((m, i) => (
            <ListRow
              key={m.memberId}
              first={i === 0}
              title={`${m.memberId} · ${[m.firstName, m.lastName].filter(Boolean).join(' ')}`}
              detail={[m.email, m.registered ? 'Signed up in the app' : 'Not signed up yet'].filter(Boolean).join(' · ')}
              right={
                <View style={styles.right}>
                  <Tag label={m.status === 'active' ? 'Active' : 'Inactive'} tone={m.status === 'active' ? 'done' : 'problem'} />
                  <Switch
                    value={m.status === 'active'}
                    disabled={!!busy}
                    accessibilityLabel={`${m.memberId} active`}
                    onValueChange={(on) => void run(m.memberId, () => setClubMemberStatus(m.memberId, on ? 'active' : 'inactive'))}
                  />
                </View>
              }
            />
          ))}
        </List>
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  paste: { minHeight: 120, borderWidth: 1, borderRadius: Radius.input, padding: Spacing.three, fontSize: 15, textAlignVertical: 'top', ...font(400) },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  right: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
