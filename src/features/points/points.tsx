import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Disclosure, EmptyState, Section, StatRow, StatTile } from '@/components/basics';
import { Box, BoxGrid, Fact, SelectMenu } from '@/components/controls';
import { PressScale } from '@/components/motion';
import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Radius, Spacing } from '@/constants/theme';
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

/** ‹ June 2026 to May 2027 › */
function PeriodPicker({ period, onChange }: { period: PointPeriod; onChange: (p: PointPeriod) => void }) {
  const theme = useTheme();
  const arrow = (dir: -1 | 1) => (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={dir < 0 ? 'Previous year' : 'Next year'}
      onPress={() => onChange(shiftPeriod(period, dir))}
      style={({ hovered }) => [styles.arrow, { borderColor: theme.inputBorder, backgroundColor: hovered ? theme.backgroundElement : theme.background }]}>
      <ThemedText style={[styles.arrowText, { color: theme.text }]}>{dir < 0 ? '‹' : '›'}</ThemedText>
    </PressScale>
  );
  return (
    <View style={styles.periodRow}>
      {arrow(-1)}
      <ThemedText type="smallBold" style={styles.periodLabel}>
        {period.label}
      </ThemedText>
      {arrow(1)}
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
  const [open, setOpen] = useState<string>();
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
          <BoxGrid min={280}>
            {staff.map((i) => {
              const mine = (entries ?? []).filter((e) => e.instructorId === i.id && inPeriod(e, period));
              return (
                <Box key={i.id} onPress={() => setOpen(open === i.id ? undefined : i.id)}>
                  <View style={styles.boxTop}>
                    <Avatar size={40} name={i.name} photo={i.photoUrl} />
                    <View style={{ flex: 1 }}>
                      <ThemedText type="smallBold" numberOfLines={2}>
                        {i.name}
                      </ThemedText>
                      {mine.length > 0 && (
                        <ThemedText type="small" themeColor="textSecondary">
                          {mine.length} entr{mine.length === 1 ? 'y' : 'ies'}
                        </ThemedText>
                      )}
                    </View>
                    <ThemedText type="smallBold" style={styles.total}>
                      {pts(totals.get(i.id) ?? 0)}
                    </ThemedText>
                  </View>
                  {open === i.id && mine.map((e) => <EntryRow key={e.id} e={e} />)}
                </Box>
              );
            })}
          </BoxGrid>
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
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, maxWidth: 420 },
  periodLabel: { flex: 1, textAlign: 'center', fontSize: 17 },
  arrow: { width: 44, height: 44, borderWidth: BorderWidth, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 26, lineHeight: 28, fontWeight: 400 },
  boxTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  total: { fontSize: 17 },
  firstEntry: { borderTopWidth: 0, paddingTop: 0, marginTop: 0 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderTopWidth: BorderWidth, paddingTop: Spacing.two, marginTop: Spacing.two },
});
