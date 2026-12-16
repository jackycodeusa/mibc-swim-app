import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, Section } from '@/components/basics';
import { Box, BoxGrid, Fact, matchesSearch, SearchBox } from '@/components/controls';
import { Avatar } from '@/components/profile-menu';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Spacing } from '@/constants/theme';
import {
  eraseDeletedAccount,
  getDeletedAccounts,
  restoreDeletedAccount,
  type DeletedAccount,
  type RestoreResult,
} from '@/data/api';
import { useData } from '@/data/use-data';
import { ErrorText } from '@/features/manager/field';
import { Tag } from '@/features/vouchers/tag';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';

const ROLE_LABEL: Record<DeletedAccount['role'], string> = {
  family: 'Family',
  instructor: 'Instructor',
  manager: 'Manager',
};

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Whole days left before the copy is erased (0 on the last day). */
function daysLeft(until: string, now = Date.now()) {
  return Math.max(0, Math.floor((new Date(until).getTime() - now) / 86_400_000));
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One plain-English line about what came back, for the manager to pass on. */
export function describeRestore(r: RestoreResult) {
  const parts = [
    `${r.displayName} is back. They sign in with member number ${r.memberId}${r.newMemberId ? ' (a new number: their old one was taken)' : ''} and their old password.`,
  ];
  if (r.requestsBack) parts.push(`${plural(r.requestsBack, 'waiting request')} came back.`);
  if (r.requestsLost) parts.push(`${plural(r.requestsLost, 'request')} couldn’t come back because the time was taken or has passed.`);
  if (r.signupsBack) parts.push(`${plural(r.signupsBack, 'group program signup')} came back.`);
  if (r.signupsLost) parts.push(`${plural(r.signupsLost, 'program signup')} couldn’t come back (closed, ended or already signed up).`);
  if (r.slotsBack) parts.push(`${plural(r.slotsBack, 'open time slot')} came back.`);
  if (r.slotsLost) parts.push(`${plural(r.slotsLost, 'time slot')} couldn’t come back because the time has passed or is taken.`);
  return parts.join(' ');
}

/**
 * Manager: accounts their owners deleted in the last 30 days. Restore brings
 * back the profile, swimmers, sign-in and whatever bookings still fit; "Erase
 * now" removes the copy for good (when the person asked for that).
 */
export function DeletedAccountsPanel() {
  const { data: accounts, error: loadError } = useData(() => getDeletedAccounts());
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState<string>();
  const { busy, error, run } = useAction();

  const list = accounts ?? [];
  const shown = list.filter((a) =>
    matchesSearch(query, a.displayName, a.memberId, a.email, ROLE_LABEL[a.role], ...(a.swimmers ?? [])),
  );
  const waiting = shown.filter((a) => !a.restoredAt);
  const restored = shown.filter((a) => a.restoredAt);

  async function restore(a: DeletedAccount) {
    setMessage(undefined);
    let result: RestoreResult | undefined;
    if (await run(a.id, async () => (result = await restoreDeletedAccount(a.id)))) {
      setMessage(result ? describeRestore(result) : `${a.displayName} is back.`);
    }
  }

  async function erase(a: DeletedAccount) {
    setMessage(undefined);
    if (await run(a.id, () => eraseDeletedAccount(a.id))) {
      setMessage(`${a.displayName}’s account was erased for good.`);
    }
  }

  return (
    <View style={styles.wrap}>
      <Section
        title="Deleted accounts"
        hint="People who deleted their own account in the last 30 days. Restore brings back their sign-in, profile and swimmers. After 30 days an account is erased for good.">
        {list.length > 3 && (
          <SearchBox value={query} onChange={setQuery} placeholder="Search by name, member number or email" />
        )}
        {message && (
          <ThemedText type="small" role="status" aria-live="polite" style={styles.message}>
            {message}
          </ThemedText>
        )}
        <ErrorText>{error ?? loadError?.message}</ErrorText>
        {!accounts && !loadError && (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        )}
        {accounts && waiting.length === 0 && (
          <EmptyState
            title={list.some((a) => !a.restoredAt) ? 'No deleted accounts match.' : 'No deleted accounts'}
            hint={
              list.some((a) => !a.restoredAt)
                ? 'Try a name or member number.'
                : 'When someone deletes their account from the Account menu, it shows up here for 30 days.'
            }
          />
        )}
        <BoxGrid min={280}>
          {waiting.map((a) => (
            <DeletedCard
              key={a.id}
              account={a}
              busy={busy === a.id}
              disabled={!!busy}
              onRestore={() => void restore(a)}
              onErase={() => void erase(a)}
            />
          ))}
        </BoxGrid>
      </Section>

      {restored.length > 0 && (
        <Section title={`Restored (${restored.length})`}>
          <BoxGrid min={280}>
            {restored.map((a) => (
              <Box key={a.id}>
                <CardTop account={a} />
                <Fact label="Restored" value={`${day(a.restoredAt!)}${a.restoredBy ? ` by ${a.restoredBy}` : ''}`} />
                {a.restoredMemberId && <Fact label="New number" value={a.restoredMemberId} />}
              </Box>
            ))}
          </BoxGrid>
        </Section>
      )}
    </View>
  );
}

function CardTop({ account: a }: { account: DeletedAccount }) {
  return (
    <View style={styles.boxTop}>
      <Avatar size={44} name={a.displayName} label={a.displayName} />
      <View style={{ flex: 1 }}>
        <ThemedText type="smallBold" style={styles.name} numberOfLines={1}>
          {a.displayName}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {ROLE_LABEL[a.role]} · #{a.memberId}
        </ThemedText>
      </View>
      {a.restoredAt ? <Tag label="Restored" tone="done" /> : <Tag label="Deleted" tone="problem" />}
    </View>
  );
}

function DeletedCard({
  account: a,
  busy,
  disabled,
  onRestore,
  onErase,
}: {
  account: DeletedAccount;
  busy: boolean;
  disabled: boolean;
  onRestore: () => void;
  onErase: () => void;
}) {
  const theme = useTheme();
  const [confirmErase, setConfirmErase] = useState(false);
  const left = daysLeft(a.restoreUntil);
  const cancelled = [
    a.cancelledRequests ? plural(a.cancelledRequests, 'waiting request') : '',
    a.cancelledSlots ? plural(a.cancelledSlots, 'open time slot') : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Box>
      <CardTop account={a} />
      <Fact label="Deleted" value={day(a.deletedAt)} />
      <Fact label="Can restore" value={left === 0 ? 'Until today' : `${plural(left, 'more day')} (until ${day(a.restoreUntil)})`} />
      <Fact label="Email" value={a.email} />
      {a.swimmers?.length ? <Fact label="Swimmers" value={a.swimmers.join(', ')} /> : null}
      {cancelled ? <Fact label="Cancelled" value={cancelled} /> : null}
      {a.problem && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {a.problem}
        </ThemedText>
      )}
      <View style={{ flex: 1 }} />
      <View style={[styles.foot, { borderTopColor: theme.backgroundSelected }]}>
        {confirmErase ? (
          <>
            <ThemedText type="small" style={styles.confirmText}>
              Erase {a.displayName}’s account for good? It can’t be restored after this.
            </ThemedText>
            <View style={styles.actions}>
              <Button title="Keep it" variant="secondary" disabled={disabled} onPress={() => setConfirmErase(false)} />
              <Button
                title={busy ? 'Erasing…' : 'Erase for good'}
                variant="danger"
                disabled={disabled}
                accessibilityLabel={`Erase for good: ${a.displayName}`}
                onPress={onErase}
              />
            </View>
          </>
        ) : (
          <View style={styles.actions}>
            <Button
              title="Erase now…"
              variant="secondary"
              disabled={disabled}
              accessibilityLabel={`Erase now: ${a.displayName}`}
              onPress={() => setConfirmErase(true)}
            />
            <Button
              title={busy ? 'Restoring…' : 'Restore'}
              disabled={disabled || !!a.problem}
              accessibilityLabel={`Restore ${a.displayName}`}
              onPress={onRestore}
            />
          </View>
        )}
      </View>
    </Box>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  boxTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginBottom: Spacing.one },
  name: { fontSize: 17, lineHeight: 22 },
  foot: { borderTopWidth: BorderWidth, paddingTop: Spacing.two, marginTop: Spacing.two, gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'flex-end' },
  confirmText: { textAlign: 'right' },
  message: { fontWeight: '600' },
});
