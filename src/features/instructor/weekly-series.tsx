import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, EmptyState, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Spacing } from '@/constants/theme';
import { getRequests, getSlots, getSwimmers, moveOccurrence } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatShortTime } from '@/features/calendar/dates';
import { repeatText } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { addDaysTo, occurrences, shortDay, type Occurrence } from '@/features/scheduling/series';
import { SelectMenu } from '@/components/controls';
import { checkMove, isoFromUsDate, isRealDate, startTimeOptions, typeUsDate, usFromIsoDate } from '@/features/instructor/slot-form';
import { useTheme } from '@/hooks/use-theme';
import type { Slot } from '@/types/booking';

const LIVE = ['pending', 'approved', 'confirmed'];

/**
 * The instructor's weekly series, kept apart from one-time times. Each series
 * lists its dates; tap one to move or skip just that week, leaving the rest of
 * the series (and its booking) as it is.
 */
export function WeeklySeries({ instructorId }: { instructorId: string }) {
  const { data: slots } = useData(() => getSlots({ instructorId }), [instructorId]);
  const { data: requests } = useData(() => getRequests({ instructorId }), [instructorId]);
  const { data: swimmers } = useData(() => getSwimmers());
  const weekly = (slots ?? []).filter((s) => s.bookingType === 'recurring' && s.status !== 'cancelled');

  if (!slots) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }
  if (weekly.length === 0) {
    return <EmptyState title="No weekly times yet." hint="Use “Open a time slot” and choose Every week." />;
  }

  return (
    <View style={{ gap: Spacing.three }}>
      {weekly.map((slot) => {
        const who = (requests ?? [])
          .filter((r) => r.slotId === slot.id && LIVE.includes(r.status))
          .map((r) => swimmers?.find((s) => s.id === r.swimmerId)?.name ?? 'Swimmer');
        return <SeriesCard key={slot.id} slot={slot} who={who} />;
      })}
    </View>
  );
}

/** "Every Wednesday at 4 PM until Mar 10 (9 lessons)" */
function seriesTitle(slot: Slot) {
  const repeat = repeatText(slot);
  const time = formatShortTime(slot.start);
  return /^Every \w+/.test(repeat) ? repeat.replace(/^(Every \w+)/, `$1 at ${time}`) : `${repeat}, ${time}`;
}

function SeriesCard({ slot, who }: { slot: Slot; who: string[] }) {
  const [picked, setPicked] = useState<string>();
  const dates = occurrences({ ...slot, recurrence: slot.recurrence && { ...slot.recurrence, exceptions: {} } });
  const changes = slot.recurrence?.exceptions ?? {};
  const chosen = dates.find((d) => d.date === picked);

  return (
    <Card>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <ThemedText type="smallBold">
            {seriesTitle(slot)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {slot.lengthMinutes} min, {slot.lessonType === 'semi-private' ? 'semi-private' : 'private'},{' '}
            {who.length ? who.join(' and ') : 'open for families'}
          </ThemedText>
        </View>
        <StatusPill status={slot.status} />
      </View>
      <View style={styles.dates}>
        <ThemedText type="small" themeColor="textSecondary">
          Move or skip a single week.
        </ThemedText>
        <Chips
          placeholder="Pick a date"
          options={dates.map((d) => ({
            value: d.date,
            label: `${shortDay(d.start)}${d.date in changes ? (changes[d.date] === null ? ' (skipped)' : ' (moved)') : ''}`,
          }))}
          value={picked ?? ''}
          onChange={(v) => setPicked(v === picked ? undefined : v)}
        />
      </View>
      {chosen && <ChangeOneDate key={chosen.date} slot={slot} usual={chosen} current={changes[chosen.date]} />}
    </Card>
  );
}

function ChangeOneDate({ slot, usual, current }: { slot: Slot; usual: Occurrence; current?: string | null }) {
  const theme = useTheme();
  const now = current ?? usual.start;
  const [typed, setTyped] = useState(usFromIsoDate(now.slice(0, 10)));
  const [time, setTime] = useState(now.slice(11, 16));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();

  async function run(newStart: string | null, message: string) {
    setError(undefined);
    setDone(undefined);
    setBusy(true);
    try {
      await moveOccurrence(slot.id, usual.date, newStart);
      setDone(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function move() {
    const date = isoFromUsDate(typed);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError('Type the date as month/day/year, like 01/20/2027, and pick a time.');
      return;
    }
    if (!isRealDate(date)) {
      setError('That date does not exist.');
      return;
    }
    if (date < addDaysTo(usual.date, -6) || date > addDaysTo(usual.date, 6)) {
      setError('Keep the new date within the same week or so. To change more, open a new time.');
      return;
    }
    const problem = checkMove(now, `${date}T${time}:00`, slot.lengthMinutes);
    if (problem) {
      setError(problem);
      return;
    }
    run(`${date}T${time}:00`, `Moved to ${shortDay(date)} at ${formatShortTime(`${date}T${time}:00`)}. The other weeks stay the same.`);
  }

  const input = [styles.input, { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background }];
  return (
    <View style={styles.change}>
      <ThemedText type="smallBold">
        Week of {shortDay(usual.date)}
        {current === null ? ' (skipped)' : current ? ` (moved to ${shortDay(current)} ${formatShortTime(current)})` : ''}
      </ThemedText>
      <View style={styles.row}>
        <TextInput
          style={input}
          value={typed}
          onChangeText={(t) => setTyped(typeUsDate(t))}
          placeholder="MM/DD/YYYY"
          keyboardType="number-pad"
          maxLength={10}
          accessibilityLabel="New date, month/day/year"
        />
        <View style={{ flex: 1, minWidth: 160 }}>
          <SelectMenu title="New start time" options={startTimeOptions(slot.lengthMinutes)} value={time} onChange={setTime} />
        </View>
      </View>
      <View style={styles.row}>
        <Button title={busy ? 'Saving…' : 'Move this week'} disabled={busy} onPress={move} />
        {current !== null && (
          <Button title="Skip this week" variant="secondary" disabled={busy} onPress={() => run(null, 'Skipped. The other weeks stay the same.')} />
        )}
        {current !== undefined && (
          <Button title="Put back" variant="secondary" disabled={busy} onPress={() => run(usual.start, 'Back to the usual time.')} />
        )}
      </View>
      {done && <ThemedText type="small">{done}</ThemedText>}
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  dates: { gap: Spacing.two, marginTop: Spacing.two },
  change: { gap: Spacing.two, marginTop: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
    minWidth: 120,
    ...font(500),
  },
});
