import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Disclosure, DisclosureGroup, EmptyState, Section, StatRow, StatTile } from '@/components/basics';
import { Box, BoxGrid, Fact, Toggle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import {
  BACKEND,
  fetchGoogleFormWaitlist,
  getClubMembers,
  getMembershipRules,
  getWaitlist,
  importWaitlist,
  saveMembershipRules,
  setWaitlistStatus,
} from '@/data/api';
import { useData } from '@/data/use-data';
import { ErrorText } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { MembershipRule, WaitlistEntry } from '@/types/booking';

import { parseFormResponses, readFormResponses, splitTable } from './google-form';
import { NON_MEMBER, rankWaitlist, type RankedEntry } from './rules';

const WANTS: Record<WaitlistEntry['wants'], string> = {
  'one-time': 'One-time opening',
  recurring: 'Regular weekly time',
  either: 'Either',
};

/**
 * Manager: the club's lesson waitlist. Entries come in from the Google Form,
 * each membership number is checked against the club member list, and the
 * club's rules (by membership type) put them in order.
 */
export function WaitlistPanel() {
  const { data: entries, error: loadError } = useData(() => getWaitlist());
  const { data: members } = useData(() => getClubMembers());
  const { data: rules } = useData(() => getMembershipRules());
  const { busy, error, run } = useAction();
  const [message, setMessage] = useState<string>();
  /** The entry just removed, and its status before, so Undo can put it back. */
  const [removed, setRemoved] = useState<{ id: string; name: string; status: WaitlistEntry['status'] }>();

  const ranked = rankWaitlist(entries ?? [], members ?? [], rules ?? []);
  const inLine = ranked.filter((r) => r.canJoin);
  const cantJoin = ranked.filter((r) => !r.canJoin);

  async function bringIn(rows: string[][], from: string) {
    const { rows: parsed, badDates } = readFormResponses(rows);
    // Responses whose timestamp is missing or not a real date are left out: the line is ordered by it.
    const skipped = badDates
      ? ` ${badDates} ${badDates === 1 ? 'response was' : 'responses were'} left out because the timestamp is missing or isn’t a real date (it decides the order). Fix ${badDates === 1 ? 'it' : 'them'} in the sheet and add again.`
      : '';
    if (!parsed.length) {
      setMessage(badDates ? skipped.trim() : `No responses found in ${from}. Check the first row has the form’s questions.`);
      return true;
    }
    let added = 0;
    const ok = await run('import', async () => {
      added = await importWaitlist(parsed);
    });
    if (ok) {
      setMessage(
        (added ? `Added ${added} new ${added === 1 ? 'entry' : 'entries'}.` : 'No new responses. Everything is already here.') + skipped,
      );
    }
    return ok;
  }

  return (
    <View style={styles.wrap}>
      {inLine.length + cantJoin.length > 0 && (
        <StatRow>
          <StatTile value={inLine.length} label="In line" />
          <StatTile value={inLine.filter((r) => r.entry.status === 'offered').length} label="Offered a time" />
          <StatTile value={cantJoin.length} label="Can’t join" />
        </StatRow>
      )}

      {BACKEND === 'sample' ? (
        <ThemedText type="small" themeColor="textSecondary">
          With sample data, paste the form’s responses below. On the shared database, one tap brings in new responses.
        </ThemedText>
      ) : (
        <View style={styles.actions}>
          <Button
            title={busy === 'form' || busy === 'import' ? 'Checking…' : 'Check the Google Form'}
            disabled={!!busy}
            onPress={async () => {
              setMessage(undefined);
              let rows: string[][] = [];
              if (await run('form', async () => (rows = await fetchGoogleFormWaitlist()))) await bringIn(rows, 'the form’s sheet');
            }}
          />
        </View>
      )}
      {message && <ThemedText type="small">{message}</ThemedText>}
      <ErrorText>{error}</ErrorText>

      <DisclosureGroup>
        <PasteResponses busy={!!busy} onImport={(rows) => bringIn(rows, 'what you pasted')} />
        <RulesEditor rules={rules ?? []} />
      </DisclosureGroup>

      <Section title="In line" hint={inLine.length ? 'Ordered by the club’s rules, then by when they filled in the form.' : undefined}>
        {removed && (
          <View style={styles.undo} role="status" aria-live="polite">
            <ThemedText type="small" style={{ flex: 1 }}>
              Removed {removed.name} from the waitlist.
            </ThemedText>
            <Button
              title={busy === 'undo' ? 'Undoing…' : 'Undo'}
              variant="secondary"
              disabled={!!busy}
              accessibilityLabel={`Undo: put ${removed.name} back on the waitlist`}
              onPress={async () => {
                if (await run('undo', () => setWaitlistStatus(removed.id, removed.status))) setRemoved(undefined);
              }}
            />
          </View>
        )}
        {!entries ? (
          loadError ? (
            <LoadError what="The waitlist" error={loadError} />
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              Loading…
            </ThemedText>
          )
        ) : inLine.length === 0 ? (
          <EmptyState title="Nobody is waiting." />
        ) : (
          <BoxGrid min={340} minHeight={230}>
            {inLine.map((r) => (
              <EntryBox key={r.entry.id} item={r} busy={!!busy} run={run} onRemoved={setRemoved} />
            ))}
          </BoxGrid>
        )}
      </Section>

      {cantJoin.length > 0 && (
        <Disclosure title="Can’t join under the rules">
          <BoxGrid min={340}>
            {cantJoin.map((r) => (
              <EntryBox key={r.entry.id} item={r} busy={!!busy} run={run} onRemoved={setRemoved} />
            ))}
          </BoxGrid>
        </Disclosure>
      )}
    </View>
  );
}

function EntryBox({
  item,
  busy,
  run,
  onRemoved,
}: {
  item: RankedEntry;
  busy: boolean;
  run: (key: string, action: () => Promise<unknown>) => Promise<boolean>;
  onRemoved: (removed: { id: string; name: string; status: WaitlistEntry['status'] }) => void;
}) {
  const { entry: e, place, canJoin, type, reason } = item;
  const next = e.status === 'waiting' ? { label: 'Mark offered', status: 'offered' as const } : { label: 'Mark placed', status: 'placed' as const };
  return (
    <Box>
      <View style={styles.top}>
        {place !== undefined && (
          <ThemedText type="smallBold" style={styles.place}>
            #{place}
          </ThemedText>
        )}
        <View style={{ flex: 1 }}>
          <ThemedText type="smallBold" style={styles.name} numberOfLines={2}>
            {e.swimmerName}
            {e.swimmerAge !== undefined ? `, ${e.swimmerAge}` : ''}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {e.parentName} · {new Date(e.submittedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </ThemedText>
        </View>
        <Tag label={type === NON_MEMBER ? 'Not a member' : type} tone={canJoin ? 'done' : 'problem'} />
      </View>
      <Fact label="Rule" value={reason} />
      <Fact label="Member #" value={e.memberId} />
      <Fact label="Wants" value={WANTS[e.wants]} />
      <Fact label="Times" value={e.preferredTimes} />
      <Fact label="Parent says" value={e.level} />
      <Fact label="Contact" value={[e.email, e.phone].filter(Boolean).join('\n')} />
      <Fact label="Notes" value={e.notes} />
      <View style={{ flex: 1 }} />
      <View style={styles.buttons}>
        {canJoin && (
          <View style={{ flex: 1 }}>
            <Button
              title={next.label}
              disabled={busy}
              accessibilityLabel={`${next.label}: ${e.swimmerName}`}
              onPress={() => void run(e.id, () => setWaitlistStatus(e.id, next.status))}
            />
          </View>
        )}
        <View style={{ flex: canJoin ? undefined : 1 }}>
          <Button
            title="Remove"
            variant="secondary"
            disabled={busy}
            accessibilityLabel={`Remove ${e.swimmerName} from the waitlist`}
            onPress={async () => {
              if (await run(e.id, () => setWaitlistStatus(e.id, 'removed'))) onRemoved({ id: e.id, name: e.swimmerName, status: e.status });
            }}
          />
        </View>
      </View>
    </Box>
  );
}

/** Paste from the form's response sheet (or a CSV download) when the link isn't set up. */
function PasteResponses({ busy, onImport }: { busy: boolean; onImport: (rows: string[][]) => Promise<boolean> }) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const rows = splitTable(text);
  const count = parseFormResponses(rows).length;
  return (
    <Disclosure title="Paste form responses">
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          In the form’s response sheet, select everything including the header row, copy, and paste here.
        </ThemedText>
        <TextInput
          multiline
          value={text}
          onChangeText={setText}
          placeholder={'Timestamp\tParent name\tEmail\tMembership number\tChild’s name\tAge\t…'}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="Form responses"
          style={[styles.paste, { color: theme.text, borderColor: theme.inputBorder }]}
        />
        <Button
          title={`Add ${count} response${count === 1 ? '' : 's'}`}
          disabled={busy || count === 0}
          onPress={async () => {
            if (await onImport(rows)) setText('');
          }}
        />
      </Card>
    </Disclosure>
  );
}

/** The club's rules: which membership types go first, and which can't join. */
function RulesEditor({ rules }: { rules: MembershipRule[] }) {
  const theme = useTheme();
  const [draft, setDraft] = useState<MembershipRule[]>();
  // What's typed in each Order box, so it can be emptied while typing (an empty box saves as 1).
  const [orderText, setOrderText] = useState<Record<number, string>>({});
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  const list = draft ?? rules;
  const edit = (i: number, patch: Partial<MembershipRule>) => {
    setSaved(false);
    setDraft(list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };
  const input = [styles.cell, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background }];
  return (
    <Disclosure title="Waitlist rules">
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          Lower numbers go first. Same number: whoever filled in the form first. “{NON_MEMBER}” covers numbers that aren’t on the member list or are inactive.
        </ThemedText>
        <View style={styles.ruleRow}>
          <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>
            Membership type
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.priorityHead}>
            Order
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.joinHead}>
            Can join
          </ThemedText>
        </View>
        {list.map((r, i) => (
          <View key={i} style={styles.ruleRow}>
            <TextInput value={r.type} onChangeText={(type) => edit(i, { type })} accessibilityLabel="Membership type" style={[input, { flex: 1 }]} />
            <TextInput
              value={orderText[i] ?? String(r.priority)}
              onChangeText={(v) => {
                const digits = v.replace(/\D/g, '').slice(0, 2);
                setOrderText({ ...orderText, [i]: digits });
                edit(i, { priority: Number(digits) || 1 });
              }}
              onBlur={() => setOrderText({ ...orderText, [i]: String(list[i]?.priority ?? 1) })}
              keyboardType="number-pad"
              accessibilityLabel={`${r.type} priority`}
              style={[input, styles.priority]}
            />
            <View style={styles.joinHead}>
              <Toggle value={r.canJoinWaitlist} onChange={(on) => edit(i, { canJoinWaitlist: on })} accessibilityLabel={`${r.type} can join`} />
            </View>
          </View>
        ))}
        <View style={styles.buttons}>
          <View style={{ flex: 1 }}>
            <Button
              title={busy ? 'Saving…' : saved ? 'Saved' : 'Save rules'}
              disabled={!!busy || !draft}
              onPress={async () => {
                if (await run('save', () => saveMembershipRules(list.filter((r) => r.type.trim())))) {
                  setDraft(undefined);
                  setOrderText({});
                  setSaved(true);
                }
              }}
            />
          </View>
          <Button
            title="Add a type"
            variant="secondary"
            onPress={() => setDraft([...list, { type: '', priority: Math.max(1, ...list.map((r) => r.priority)), canJoinWaitlist: true }])}
          />
        </View>
        <ErrorText>{error}</ErrorText>
      </Card>
    </Disclosure>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginBottom: Spacing.one },
  place: { fontSize: 20, lineHeight: 24, minWidth: 34 },
  name: { fontSize: 17, lineHeight: 22 },
  buttons: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  undo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  paste: { minHeight: 120, borderWidth: 1, borderRadius: Radius.input, padding: Spacing.three, fontSize: 15, textAlignVertical: 'top', ...font(400) },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  cell: { borderWidth: 1, borderRadius: Radius.input, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: 15, ...font(500) },
  priority: { width: 56, textAlign: 'center' },
  priorityHead: { width: 56, textAlign: 'center' },
  joinHead: { width: 64, alignItems: 'center', textAlign: 'center' },
});
