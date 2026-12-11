import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Slot } from '@/types/booking';

import { dateKey, formatTime, monthGrid, weekDays, type CalendarMode } from './calendar';

const BLUE = '#208AEF';
const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Day / Week / Month switch. */
export function ModeSwitch({ mode, onChange }: { mode: CalendarMode; onChange: (m: CalendarMode) => void }) {
  const modes: { value: CalendarMode; label: string }[] = [
    { value: 'day', label: 'Day' },
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
  ];
  return (
    <View style={styles.segment}>
      {modes.map(({ value, label }) => {
        const selected = value === mode;
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(value)}
            style={[styles.segmentItem, selected && styles.segmentItemSelected]}>
            <ThemedText style={selected ? styles.segmentTextSelected : styles.segmentText}>{label}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "‹  Jan 10 – 16  ›": the current range with previous and next arrows. */
export function RangeHeader({
  label,
  onPrev,
  onNext,
}: {
  label: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <View style={styles.rangeRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous" onPress={onPrev} hitSlop={12}>
        <ThemedText style={styles.arrow}>‹</ThemedText>
      </Pressable>
      <ThemedText type="smallBold" style={styles.rangeLabel}>
        {label}
      </ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={onNext} hitSlop={12}>
        <ThemedText style={styles.arrow}>›</ThemedText>
      </Pressable>
    </View>
  );
}

interface SlotProps {
  instructorName: (id: string) => string;
  onRequest: (slot: Slot) => void;
  canRequest: boolean;
}

/** One opening: time, instructor, length, note, and a Request button. */
export function SlotCard({ slot, instructorName, onRequest, canRequest }: SlotProps & { slot: Slot }) {
  return (
    <Card>
      <View style={styles.slotTop}>
        <ThemedText type="smallBold">{formatTime(slot.start)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {slot.lengthMinutes} min{slot.bookingType === 'recurring' ? ' · weekly' : ''}
        </ThemedText>
      </View>
      <ThemedText type="small">{instructorName(slot.instructorId)}</ThemedText>
      {slot.note && (
        <ThemedText type="small" themeColor="textSecondary">
          {slot.note}
        </ThemedText>
      )}
      <Button title="Request this time" disabled={!canRequest} onPress={() => onRequest(slot)} />
    </Card>
  );
}

/** One-line opening for the week view: time, instructor, length, and a small Request button. */
function SlotRow({ slot, instructorName, onRequest, canRequest }: SlotProps & { slot: Slot }) {
  return (
    <ThemedView type="backgroundElement" style={styles.row}>
      <View style={styles.rowText}>
        <ThemedText type="smallBold">
          {formatTime(slot.start)} · {slot.lengthMinutes} min
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {instructorName(slot.instructorId)}
        </ThemedText>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Request ${formatTime(slot.start)} with ${instructorName(slot.instructorId)}`}
        disabled={!canRequest}
        onPress={() => onRequest(slot)}
        style={({ pressed }) => [styles.rowButton, (pressed || !canRequest) && { opacity: 0.6 }]}>
        <ThemedText type="smallBold" style={styles.rowButtonText}>
          Request
        </ThemedText>
      </Pressable>
    </ThemedView>
  );
}

/** Every opening on one day. */
export function DayView({ slots, ...rest }: SlotProps & { slots: Slot[] }) {
  if (slots.length === 0) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        No openings this day. Try the arrows or switch to Week or Month.
      </ThemedText>
    );
  }
  return (
    <>
      {slots.map((slot) => (
        <SlotCard key={slot.id} slot={slot} {...rest} />
      ))}
    </>
  );
}

/** Seven days, each with a compact list of openings. Tap a day name to open it in Day view. */
export function WeekView({
  anchor,
  byDay,
  onPickDay,
  ...rest
}: SlotProps & { anchor: Date; byDay: Map<string, Slot[]>; onPickDay: (d: Date) => void }) {
  return (
    <>
      {weekDays(anchor).map((day) => {
        const daySlots = byDay.get(dateKey(day)) ?? [];
        return (
          <View key={dateKey(day)} style={styles.weekDay}>
            <Pressable accessibilityRole="button" onPress={() => onPickDay(day)}>
              <ThemedText type="smallBold">
                {day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
                {daySlots.length > 0 ? `  ·  ${daySlots.length} open` : ''}
                {daySlots.length > 0 && <ThemedText type="small" style={styles.segmentText}>{'  '}See day ›</ThemedText>}
              </ThemedText>
            </Pressable>
            {daySlots.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                No openings
              </ThemedText>
            ) : (
              daySlots.map((slot) => <SlotRow key={slot.id} slot={slot} {...rest} />)
            )}
          </View>
        );
      })}
    </>
  );
}

/** Calendar grid with the number of openings on each day. Tap a day to see it. */
export function MonthView({
  anchor,
  byDay,
  onPickDay,
}: {
  anchor: Date;
  byDay: Map<string, Slot[]>;
  onPickDay: (d: Date) => void;
}) {
  const theme = useTheme();
  return (
    <ThemedView type="backgroundElement" style={styles.month}>
      <View style={styles.monthRow}>
        {WEEKDAY_LETTERS.map((letter, i) => (
          <ThemedText key={i} type="small" themeColor="textSecondary" style={styles.monthHead}>
            {letter}
          </ThemedText>
        ))}
      </View>
      {monthGrid(anchor).map((week, w) => (
        <View key={w} style={styles.monthRow}>
          {week.map((day, i) => {
            if (!day) return <View key={i} style={styles.monthCell} />;
            const count = byDay.get(dateKey(day))?.length ?? 0;
            return (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={`${day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}, ${count} openings`}
                onPress={() => onPickDay(day)}
                style={[styles.monthCell, count > 0 && { backgroundColor: theme.background }]}>
                <ThemedText type="small" themeColor={count > 0 ? 'text' : 'textSecondary'}>
                  {day.getDate()}
                </ThemedText>
                {count > 0 && (
                  <View style={styles.badge}>
                    <ThemedText style={styles.badgeText}>{count}</ThemedText>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
      <ThemedText type="small" themeColor="textSecondary" style={styles.monthHint}>
        Blue numbers show how many openings a day has. Tap a day to see them.
      </ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: BLUE,
    borderRadius: Spacing.two,
    overflow: 'hidden',
  },
  segmentItem: { flex: 1, paddingVertical: Spacing.two, alignItems: 'center' },
  segmentItemSelected: { backgroundColor: BLUE },
  segmentText: { color: BLUE },
  segmentTextSelected: { color: '#ffffff', fontWeight: 600 },
  rangeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rangeLabel: { fontSize: 18, lineHeight: 26 },
  arrow: { fontSize: 32, lineHeight: 36, color: BLUE, paddingHorizontal: Spacing.two },
  slotTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  weekDay: { gap: Spacing.one },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
  },
  rowText: { flex: 1 },
  rowButton: {
    backgroundColor: BLUE,
    borderRadius: Spacing.two,
    paddingVertical: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.three,
  },
  rowButtonText: { color: '#ffffff' },
  month: { borderRadius: Spacing.three, padding: Spacing.two, gap: Spacing.one },
  monthRow: { flexDirection: 'row', gap: Spacing.one },
  monthHead: { flex: 1, textAlign: 'center' },
  monthCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.half,
  },
  badge: {
    minWidth: 20,
    paddingHorizontal: Spacing.one,
    borderRadius: 10,
    backgroundColor: BLUE,
    alignItems: 'center',
  },
  badgeText: { color: '#ffffff', fontSize: 12, lineHeight: 16, fontWeight: 700 },
  monthHint: { padding: Spacing.one },
});
