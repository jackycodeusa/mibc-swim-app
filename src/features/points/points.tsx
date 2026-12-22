import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Disclosure, EmptyState, Section, StatRow, StatTile } from '@/components/basics';
import { ArrowButton } from '@/components/arrow-button';
import { DataTable } from '@/components/data-table';
import { Fact, SelectMenu } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Spacing, Type } from '@/constants/theme';
import { addPointEntry, getInstructors, getPointEntries } from '@/data/api';
import { useData } from '@/data/use-data';
import { DateField } from '@/features/calendar/date-field';
import { fromKey, pacificNow } from '@/features/calendar/dates';
import { ErrorText, Field, Labeled } from '@/features/manager/field';
import { LoadError } from '@/features/records/load-error';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { PointEntry } from '@/types/booking';

import { checkPointEntry, parsePoints, POINTS_REASON_MAX } from './checks';
import { balances, inPeriod, pointPeriod, shiftPeriod, type PointPeriod } from './period';

const today = () => pacificNow().slice(0, 10);
const shortDate = (key: string) => fromKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const pts = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} point${n === 1 ? '' : 's'}`;

/** Steps through June to May years. */
function PeriodPicker({ period, onChange }: { period: PointPeriod; onChange: (p: PointPeriod) => void }) {
  return (
    <View style={styles.periodRow}>
      <ArrowButton dir={-1} label="Previous year" onPress={() => onChange(shiftPeriod(period, -1))} />
      <ArrowButton dir={1} label="Next year" onPress={() => onChange(shiftPeriod(period, 1))} />
      <ThemedText style={Type.cardTitle}>{period.label}</ThemedText>
    </View>
  );
}

function EntryRow({ e, who, first }: { e: PointEntry; who?: string; first?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.entry, { borderTopColor: theme.backgroundSelected }, first && styles.firstEntry]}>
      <View style={{ flex: 1 }}>
        <ThemedText type="small">{e.reason}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {[who, shortDate(e.earnedOn)].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      <ThemedText type="smallBold" style={{ color: e.points < 0 ? theme.danger : theme.text }}>
        {e.points > 0 ? '+' : ''}
        {e.points}
      </ThemedText>
    </View>
  );
}

/** Instructor: their point balance for the June to May year, and what earned it. */
export function InstructorPoints({ instructorId }: { instructorId: string }) {
  const { data: entries, error } = useData(() => getPointEntries({ instructorId }), [instructorId]);
  const [period, setPeriod] = useState(() => pointPeriod(today()));
  const list = (entries ?? []).filter((e) => inPeriod(e, period));
  const total = balances(list, period).get(instructorId) ?? 0;
  return (
    <Section>
      <PeriodPicker period={period} onChange={setPeriod} />
      {entries && (
        <StatRow>
          <StatTile value={Number.isInteger(total) ? total : total.toFixed(1)} label="Points this year" />
        </StatRow>
      )}
      {!entries ? (
        error ? <LoadError what="Your points" error={error} /> : null
      ) : list.length ? (
        <Card>
          {list.map((e, i) => (
            <EntryRow key={e.id} e={e} first={i === 0} />
          ))}
        </Card>
      ) : (
        <EmptyState title="No points this year yet." hint="A manager adds them, for example for teaching a group session." />
      )}
    </Section>
  );
}

/** Manager: every instructor's balance for the year, and adding points. */
export function ManagerPoints() {
  const { data: entries, error: entriesError } = useData(() => getPointEntries());
  const { data: instructors } = useData(() => getInstructors());
  const [period, setPeriod] = useState(() => pointPeriod(today()));
  const entriesOf = (id: string) => (entries ?? []).filter((e) => e.instructorId === id && inPeriod(e, period));
  const totals = balances(entries ?? [], period);
  const staff = [...(instructors ?? [])]
    .filter((i) => (i.active && !i.setupPending) || totals.has(i.id))
    .sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0) || a.name.localeCompare(b.name));

  return (
    <View style={styles.wrap}>
      <PeriodPicker period={period} onChange={setPeriod} />
      <AddPoints />
      <Section title="Balances">
        {!entries && entriesError ? (
          <LoadError what="Points" error={entriesError} />
        ) : instructors && staff.length === 0 ? (
          <EmptyState title="No instructors yet." />
        ) : (
          <DataTable
            label="Point balances"
            rows={staff}
            rowKey={(i) => i.id}
            rowName={(i) => i.name}
            columns={[
              { title: 'Instructor', flex: 2, cell: (i) => i.name },
              { title: 'Entries', cell: (i) => entriesOf(i.id).length },
              { title: 'Balance', cell: (i) => pts(totals.get(i.id) ?? 0) },
            ]}
            detail={(i) => {
              const mine = entriesOf(i.id);
              return mine.length ? (
                <View>
                  {mine.map((e) => (
                    <EntryRow key={e.id} e={e} />
                  ))}
                </View>
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  No points this year.
                </ThemedText>
              );
            }}
          />
        )}
      </Section>
    </View>
  );
}

function AddPoints() {
  const { data: instructors } = useData(() => getInstructors());
  const [who, setWho] = useState<string>();
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(today);
  const [done, setDone] = useState<string>();
  const { busy, error, run, setError } = useAction();
  const n = parsePoints(points);
  return (
    <Disclosure title="Add points">
      <Card>
        <Labeled label="Instructor">
          <SelectMenu
            options={(instructors ?? []).filter((i) => i.active).map((i) => ({ value: i.id, label: i.name }))}
            value={who}
            onChange={setWho}
            placeholder="Choose an instructor"
            searchPlaceholder="Search instructors"
          />
        </Labeled>
        <Field label="Points (a minus sign takes points away)" value={points} keyboardType="numbers-and-punctuation" onChangeText={setPoints} />
        <Field label="What for" value={reason} placeholder="Taught summer session 1" maxLength={POINTS_REASON_MAX} onChangeText={setReason} />
        <DateField label="Date earned" value={date} onChange={setDate} />
        <Fact label="Counts in" value={/^\d{4}-\d{2}-\d{2}$/.test(date) ? pointPeriod(date).label : undefined} />
        <Button
          title={busy ? 'Saving…' : 'Add points'}
          disabled={!!busy || !who || !points.trim() || !reason.trim()}
          onPress={async () => {
            setDone(undefined);
            const problem = checkPointEntry({ points: n, reason, earnedOn: date.trim() });
            if (problem) return setError(problem);
            if (await run('add', () => addPointEntry({ instructorId: who!, points: n, reason, earnedOn: date.trim() }))) {
              setDone(`Added ${pts(n)} for ${instructors?.find((i) => i.id === who)?.name}.`);
              setPoints('');
              setReason('');
            }
          }}
        />
        {done && <ThemedText type="small">{done}</ThemedText>}
        <ErrorText>{error}</ErrorText>
      </Card>
    </Disclosure>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  firstEntry: { borderTopWidth: 0, paddingTop: 0, marginTop: 0 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderTopWidth: BorderWidth, paddingTop: Spacing.two, marginTop: Spacing.two },
});
