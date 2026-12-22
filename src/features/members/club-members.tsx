import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Disclosure, DisclosureGroup, EmptyState, Section, StatRow, StatTile } from '@/components/basics';
import { DataTable } from '@/components/data-table';
import { matchesSearch, SEARCH_WIDTH, SearchBox, Toggle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getClubMembers, saveClubMembers, setClubMemberStatus, type ClubMemberInput } from '@/data/api';
import { splitTable } from '@/features/waitlist/google-form';
import { useData } from '@/data/use-data';
import { ErrorText, Field, TextBox } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import type { ClubMember } from '@/types/booking';

/**
 * One line of a pasted list: "member number, last name, first name, email, membership type".
 * Commas or tabs (a copy from Excel uses tabs), with quoted cells like
 * "Smith, Jr." as Excel and Google Sheets write them. A header row is skipped.
 * A number listed twice counts once (the last line wins, as when saving).
 */
export function parseMemberList(text: string): ClubMemberInput[] {
  const rows = splitTable(text)
    .map((cols) => cols.map((x) => x.trim()))
    .filter((cols) => cols[0] && cols[1]);
  // A header: its first cell says "member", or the first row has no digits where the number goes.
  const isHeader = (cols: string[], i: number) => /member/i.test(cols[0]) || (i === 0 && !/\d/.test(cols[0]));
  const byNumber = new Map<string, ClubMemberInput>();
  rows.forEach((cols, i) => {
    if (isHeader(cols, i)) return;
    const [memberId, lastName, firstName, email, membershipType] = cols;
    const key = memberId.toUpperCase();
    byNumber.delete(key);
    byNumber.set(key, { memberId, lastName, firstName, email, membershipType });
  });
  return [...byNumber.values()];
}

const fullName = (m: ClubMember) => [m.firstName, m.lastName].filter(Boolean).join(' ') || m.memberId;

/**
 * Manager: the club's list of membership numbers. Families can only create
 * an account with an active number on this list (and the matching last name).
 * Paste the list from the club's member system, or add people one at a time.
 */
export function ClubMembersPanel() {
  const { data: members, error: loadError } = useData(() => getClubMembers());
  const [search, setSearch] = useState('');
  const [one, setOne] = useState({ memberId: '', lastName: '', firstName: '', email: '', membershipType: '' });
  const [pasted, setPasted] = useState('');
  const [replace, setReplace] = useState(false);
  const [message, setMessage] = useState<string>();
  const { busy, error, run } = useAction();

  const list = members ?? [];
  const shown = list.filter((m) => matchesSearch(search, m.memberId, m.lastName, m.firstName, m.email, m.membershipType));
  const parsed = parseMemberList(pasted);

  return (
    <View style={styles.wrap}>
      {list.length > 0 && (
        <StatRow>
          <StatTile value={list.length} label="Members on the list" />
          <StatTile value={list.filter((m) => m.status === 'active').length} label="Active" />
          <StatTile value={list.filter((m) => m.registered).length} label="Signed up in the app" />
        </StatRow>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Only active numbers on this list can sign up. One account per number.
      </ThemedText>

      <DisclosureGroup>
        <Disclosure title="Add one member">
          <Card>
            <Field label="Membership number" value={one.memberId} autoCapitalize="characters" onChangeText={(memberId) => setOne({ ...one, memberId })} />
            <Field label="Last name" value={one.lastName} onChangeText={(lastName) => setOne({ ...one, lastName })} />
            <Field label="First name (optional)" value={one.firstName} onChangeText={(firstName) => setOne({ ...one, firstName })} />
            <Field label="Email (optional)" value={one.email} autoCapitalize="none" keyboardType="email-address" onChangeText={(email) => setOne({ ...one, email })} />
            <Field label="Membership type, e.g. Family or Social" value={one.membershipType} onChangeText={(membershipType) => setOne({ ...one, membershipType })} />
            <Button
              title={busy === 'one' ? 'Saving…' : 'Add to the list'}
              disabled={!!busy || !one.memberId.trim() || !one.lastName.trim()}
              onPress={async () => {
                if (await run('one', () => saveClubMembers([one]))) {
                  setMessage(`Added ${one.memberId.toUpperCase()}.`);
                  setOne({ memberId: '', lastName: '', firstName: '', email: '', membershipType: '' });
                }
              }}
            />
          </Card>
        </Disclosure>

        <Disclosure title="Paste the club’s member list">
          <Card>
            <ThemedText type="small" themeColor="textSecondary">
              One member per line: membership number, last name, first name, email, membership type. Copy the columns straight from Excel.
            </ThemedText>
            <TextBox
              multiline
              value={pasted}
              onChangeText={setPasted}
              placeholder={'10452, Okafor, Jamie, jamie@example.com, Family\n10453, Patel, Priya, , Social'}
              style={styles.paste}
            />
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <ThemedText type="smallBold">This is the whole list</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Members not in it are marked inactive (never deleted).
                </ThemedText>
              </View>
              <Toggle value={replace} onChange={setReplace} accessibilityLabel="This is the whole list" />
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
      </DisclosureGroup>

      {message && <ThemedText type="small">{message}</ThemedText>}
      <ErrorText>{error}</ErrorText>

      <Section title="Members">
        <View style={styles.searchRow}>
          <View style={styles.searchCell}>
            <SearchBox value={search} onChange={setSearch} placeholder="Search by number, name or email" />
          </View>
          {members && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.count}>
              {shown.length} of {list.length}
            </ThemedText>
          )}
        </View>
        {!members && loadError ? (
          <LoadError what="The member list" error={loadError} />
        ) : !members ? (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        ) : shown.length === 0 ? (
          <EmptyState
            title={list.length ? 'No members match.' : 'No members on the list yet.'}
            hint={list.length ? 'Try a membership number or last name.' : 'Paste the club’s member list above.'}
          />
        ) : (
          <DataTable
            label="Club members"
            rows={shown.slice(0, 200)}
            rowKey={(m) => m.memberId}
            rowName={fullName}
            columns={[
              { title: 'Name', flex: 1.4, cell: fullName },
              { title: 'Number', width: 100, cell: (m) => m.memberId },
              { title: 'Membership', cell: (m) => m.membershipType ?? '' },
              { title: 'Email', flex: 1.8, cell: (m) => m.email ?? '' },
              { title: 'App account', cell: (m) => (m.registered ? 'Signed up' : 'Not yet') },
              {
                title: 'Status',
                width: 80,
                corner: true,
                cell: (m) => <Tag label={m.status === 'active' ? 'Active' : 'Inactive'} tone={m.status === 'active' ? 'done' : 'neutral'} />,
              },
              {
                title: 'Can book',
                width: 72,
                cell: (m) => (
                  <Toggle
                    value={m.status === 'active'}
                    disabled={!!busy}
                    accessibilityLabel={`${m.memberId} can sign up and book`}
                    onChange={(on) => void run(m.memberId, () => setClubMemberStatus(m.memberId, on ? 'active' : 'inactive'))}
                  />
                ),
              },
            ]}
          />
        )}
        {shown.length > 200 && (
          <ThemedText type="small" themeColor="textSecondary">
            Showing the first 200. Search to find the others.
          </ThemedText>
        )}
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  paste: { minHeight: 120 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  searchRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.three },
  count: { marginLeft: 'auto' },
  searchCell: { flexGrow: 1, flexShrink: 1, flexBasis: 320, minWidth: 0, maxWidth: SEARCH_WIDTH },
});
