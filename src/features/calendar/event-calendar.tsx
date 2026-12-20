import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type MouseEvent,
  type ViewStyle,
} from 'react-native';

import { PressScale, SlidingHighlight, useFrames } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BorderWidth, FloatingShadow, Radius, Spacing, Tint, TintText } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import {
  addDays,
  dateKey,
  formatLongDate,
  formatShortTime,
  formatTimeRange,
  fromKey,
  groupByDay,
  rangeLabel,
  sameDay,
  startOfWeek,
  step,
  weekDays,
  type CalendarMode,
  pacificToday,
} from './dates';
import { EventDetails, KindBadge, type EventDetailsProps } from './event-details';
import { EVENT_KINDS, type CalendarEvent, type EventKind } from './events';

const BLUE = Tint;
const LINK = TintText;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Calendars at least this wide show event names in the month grid; narrower ones show a count and colour bars. */
const WIDE = 560;
const CHIPS_PER_CELL = 3;
const TOOLTIP_WIDTH = 280;

interface Hover {
  event: CalendarEvent;
  x: number;
  y: number;
  above: boolean;
}

export interface EventCalendarProps extends Omit<EventDetailsProps, 'event' | 'onClose'> {
  events: CalendarEvent[];
  loading?: boolean;
  /** Kinds to show in the legend, in order. Defaults to every kind present. */
  kinds?: EventKind[];
  /** Calendar layout to start in. */
  initialMode?: CalendarMode;
}

/**
 * Interactive calendar of lesson times, shared by the family, instructor and
 * manager views.
 *
 * - Month, Week and Day layouts, with arrows and a Today button.
 * - Each date shows its lessons, colored by status. The legend doubles as a filter.
 * - Hover over a lesson (web) or press and hold it (phone) for a quick summary.
 * - Click or tap a lesson to open its full details: time, instructor, the
 *   swimmer and guardian enrolled, the request, and buttons for your role.
 */
export function EventCalendar({ events, loading, kinds, initialMode = 'month', ...details }: EventCalendarProps) {
  const theme = useTheme();
  const [mode, setMode] = useState<CalendarMode>(initialMode);
  const [pickedDate, setPickedDate] = useState<Date>();
  const [openId, setOpenId] = useState<string>();
  const [hover, setHover] = useState<Hover>();
  const [preview, setPreview] = useState<CalendarEvent>();
  const [hidden, setHidden] = useState<Set<EventKind>>(new Set());
  const [width, setWidth] = useState(0);

  const wide = width >= WIDE;
  const visible = events.filter((e) => !hidden.has(e.kind));
  const byDay = groupByDay(visible);
  const legendKinds =
    kinds ?? (Object.keys(EVENT_KINDS) as EventKind[]).filter((k) => events.some((e) => e.kind === k));

  // Until someone moves the calendar, start on the first upcoming lesson.
  // The club's today (Pacific), not the device's, so it matches lesson times from any time zone.
  const todayKey = pacificToday();
  const firstUpcoming = [...groupByDay(events).keys()].find((k) => k >= todayKey);
  const anchor = pickedDate ?? (firstUpcoming ? fromKey(firstUpcoming) : fromKey(todayKey));

  const openEvent = events.find((e) => e.id === openId);

  function open(event: CalendarEvent) {
    setHover(undefined);
    setPreview(undefined);
    setOpenId(event.id);
  }

  function pickDay(day: Date, switchTo?: CalendarMode) {
    setPickedDate(day);
    if (switchTo) setMode(switchTo);
  }

  function toggleKind(kind: EventKind) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  }

  const chipHandlers = {
    onOpen: open,
    onHover: setHover,
    onPreview: setPreview,
  };

  return (
    <View style={styles.root} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {/* Toolbar: arrows, Today, the range, and the layout switch. */}
      <View style={[styles.toolbar, !wide && styles.toolbarNarrow]}>
        <View style={styles.navRow}>
          <IconButton label="‹" accessibilityLabel="Previous" onPress={() => setPickedDate((cur) => step(cur ?? anchor, mode, -1))} />
          <PressScale
            accessibilityRole="button"
            onPress={() => setPickedDate(fromKey(pacificToday()))}
            style={[styles.todayButton, { borderColor: theme.backgroundSelected }]}>
            <ThemedText type="smallBold">Today</ThemedText>
          </PressScale>
          <IconButton label="›" accessibilityLabel="Next" onPress={() => setPickedDate((cur) => step(cur ?? anchor, mode, 1))} />
          <ThemedText style={styles.rangeLabel} numberOfLines={1}>
            {rangeLabel(anchor, mode)}
          </ThemedText>
        </View>
        <ModeSwitch mode={mode} onChange={setMode} />
      </View>

      {legendKinds.length > 1 && (
        <View style={styles.legend}>
          {legendKinds.map((kind) => {
            const off = hidden.has(kind);
            const { color, label } = EVENT_KINDS[kind];
            return (
              <PressScale
                key={kind}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !off }}
                aria-checked={!off}
                accessibilityLabel={`Show ${label}`}
                onPress={() => toggleKind(kind)}
                containerStyle={styles.legendCell}
                style={[styles.legendItem, { borderColor: off ? theme.backgroundSelected : color, backgroundColor: theme.background }]}>
                <View style={[styles.legendSwatch, { backgroundColor: off ? 'transparent' : color, borderColor: color }]} />
                <ThemedText type="small" themeColor={off ? 'textSecondary' : 'text'} style={styles.legendLabel}>
                  {off ? `${label} (hidden)` : label}
                </ThemedText>
              </PressScale>
            );
          })}
        </View>
      )}

      {loading && events.length === 0 && <ThemedText themeColor="textSecondary">Loading the calendar…</ThemedText>}

      {mode === 'month' && (
        <>
          <MonthGrid
            anchor={anchor}
            byDay={byDay}
            wide={wide}
            selected={anchor}
            onPickDay={(d) => pickDay(d)}
            onOpenDay={(d) => pickDay(d, 'day')}
            {...chipHandlers}
          />
          <DayAgenda day={anchor} events={byDay.get(dateKey(anchor)) ?? []} onOpen={open} heading />
        </>
      )}

      {mode === 'week' &&
        (wide ? (
          <WeekColumns anchor={anchor} byDay={byDay} onOpenDay={(d) => pickDay(d, 'day')} {...chipHandlers} />
        ) : (
          weekDays(anchor).map((day) => (
            <DayAgenda
              key={dateKey(day)}
              day={day}
              events={byDay.get(dateKey(day)) ?? []}
              onOpen={open}
              heading
              compact
            />
          ))
        ))}

      {mode === 'day' && <DayAgenda day={anchor} events={byDay.get(dateKey(anchor)) ?? []} onOpen={open} />}

      {hover && Platform.OS === 'web' && <HoverCard hover={hover} showPeople={details.showPeople} />}

      {/* Press-and-hold preview on phones. */}
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(undefined)}>
        <Pressable style={styles.previewBackdrop} onPress={() => setPreview(undefined)}>
          {preview && (
            <PressScale scaleTo={0.98} onPress={() => open(preview)}>
              <EventSummary event={preview} showPeople={details.showPeople} hint="Tap for full details" />
            </PressScale>
          )}
        </Pressable>
      </Modal>

      <EventDetails event={openEvent} onClose={() => setOpenId(undefined)} {...details} />
    </View>
  );
}

// ---- toolbar pieces ----------------------------------------------------------

function IconButton({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={[styles.iconButton, { borderColor: theme.backgroundSelected }]}>
      <ThemedText style={styles.iconButtonText}>{label}</ThemedText>
    </PressScale>
  );
}

/** Month / Week / Day switch. */
export function ModeSwitch({ mode, onChange }: { mode: CalendarMode; onChange: (m: CalendarMode) => void }) {
  const theme = useTheme();
  const modes: { value: CalendarMode; label: string }[] = [
    { value: 'month', label: 'Month' },
    { value: 'week', label: 'Week' },
    { value: 'day', label: 'Day' },
  ];
  const { frames, onLayoutAt } = useFrames(modes.length);
  return (
    <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
      <SlidingHighlight
        frames={frames}
        index={modes.findIndex((m) => m.value === mode)}
        style={[styles.segmentItemSelected, { backgroundColor: theme.background }]}
      />
      {modes.map(({ value, label }, i) => {
        const selected = value === mode;
        return (
          <View key={value} style={styles.segmentCell} onLayout={onLayoutAt(i)}>
            <PressScale
              accessibilityRole="button"
              accessibilityState={{ selected }}
              aria-pressed={selected}
              onPress={() => onChange(value)}
              style={styles.segmentItem}>
              <ThemedText type={selected ? 'smallBold' : 'small'} themeColor={selected ? 'text' : 'textSecondary'}>
                {label}
              </ThemedText>
            </PressScale>
          </View>
        );
      })}
    </View>
  );
}

// ---- event chip with hover summary ---------------------------------------------

interface ChipHandlers {
  onOpen: (e: CalendarEvent) => void;
  onHover: (h: Hover | undefined) => void;
  onPreview: (e: CalendarEvent) => void;
}

/** A small colored block for one lesson: "4 PM Ellie". */
function EventChip({
  event,
  tall,
  onOpen,
  onHover,
  onPreview,
}: ChipHandlers & { event: CalendarEvent; tall?: boolean }) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const { color } = EVENT_KINDS[event.kind];

  function hoverIn(e: MouseEvent) {
    setHovered(true);
    const target = e.currentTarget as unknown as { getBoundingClientRect?: () => DOMRect } | null;
    const rect = target?.getBoundingClientRect?.();
    const x = rect ? rect.left : e.nativeEvent.clientX;
    const bottom = rect ? rect.bottom : e.nativeEvent.clientY;
    const top = rect ? rect.top : e.nativeEvent.clientY;
    const viewH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const above = bottom + 200 > viewH;
    onHover({ event, x, y: above ? top : bottom, above });
  }

  return (
    <PressScale
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${formatShortTime(event.start)}, ${event.title}, ${EVENT_KINDS[event.kind].label}`}
      onPress={() => onOpen(event)}
      onLongPress={() => onPreview(event)}
      onHoverIn={hoverIn}
      onHoverOut={() => {
        setHovered(false);
        onHover(undefined);
      }}
      style={[
        styles.chip,
        tall && styles.chipTall,
        {
          backgroundColor: hovered ? `${color}55` : `${color}2E`,
          borderLeftColor: color,
        },
        Platform.OS === 'web' && ({ cursor: 'pointer' } as ViewStyle),
      ]}>
      <ThemedText numberOfLines={1} style={[styles.chipText, { color: theme.text }]}>
        <ThemedText style={[styles.chipTime, { color }]}>{formatShortTime(event.start)} </ThemedText>
        {event.label}
      </ThemedText>
      {tall && (
        <ThemedText numberOfLines={1} style={[styles.chipSub, { color: theme.textSecondary }]}>
          {event.lengthMinutes} min, {event.instructor ? event.instructor.name.replace(/^Coach\s+/i, '') : ''}
        </ThemedText>
      )}
    </PressScale>
  );
}

/** The quick summary shown on hover (web) or press-and-hold (phone). */
function EventSummary({
  event,
  showPeople,
  hint,
}: {
  event: CalendarEvent;
  showPeople: (e: CalendarEvent) => boolean;
  hint: string;
}) {
  const theme = useTheme();
  const people = event.request && showPeople(event);
  return (
    <ThemedView style={[styles.summary, { borderColor: theme.backgroundSelected }]}>
      <View style={[styles.summaryBar, { backgroundColor: EVENT_KINDS[event.kind].color }]} />
      <View style={styles.summaryBody}>
        <KindBadge event={event} />
        <ThemedText type="smallBold">{event.title}</ThemedText>
        <ThemedText type="small">
          {formatLongDate(event.start)}
          {'\n'}
          {formatTimeRange(event.start, event.lengthMinutes)}, {event.lengthMinutes} min
          {event.slot.bookingType === 'recurring' ? ', weekly' : ''}
        </ThemedText>
        {event.instructor && <ThemedText type="small">Instructor: {event.instructor.name}</ThemedText>}
        {people &&
          event.people
            .filter((p) => !p.theirs && p.swimmer)
            .map((p) => (
              <ThemedText key={p.request.id} type="small">
                Swimmer: {p.swimmer!.name}, age {p.swimmer!.age}
                {p.family ? `\nGuardian: ${p.family.guardianName}` : ''}
              </ThemedText>
            ))}
        {!event.request && event.kind !== 'cancelled' && (
          <ThemedText type="small" themeColor="textSecondary">
            No swimmer enrolled yet
          </ThemedText>
        )}
        {event.slot.note && (
          <ThemedText type="small" themeColor="textSecondary">
            “{event.slot.note}”
          </ThemedText>
        )}
        <ThemedText type="small" style={{ color: LINK }}>
          {hint}
        </ThemedText>
      </View>
    </ThemedView>
  );
}

function HoverCard({ hover, showPeople }: { hover: Hover; showPeople: (e: CalendarEvent) => boolean }) {
  const viewW = typeof window !== 'undefined' ? window.innerWidth : 1000;
  const viewH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(8, Math.min(hover.x, viewW - TOOLTIP_WIDTH - 8));
  const position = hover.above ? { bottom: viewH - hover.y + 6 } : { top: hover.y + 6 };
  return (
    <View
      pointerEvents="none"
      style={[{ position: 'fixed', left, width: TOOLTIP_WIDTH, zIndex: 1000 } as unknown as ViewStyle, position]}>
      <EventSummary event={hover.event} showPeople={showPeople} hint="Click for full details" />
    </View>
  );
}

// ---- month ---------------------------------------------------------------------

/** Every date to draw for the month, including the greyed days before and after it. */
function monthWeeks(anchor: Date): Date[][] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const daysInMonth = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + daysInMonth) / 7);
  const start = startOfWeek(first);
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
}

function MonthGrid({
  anchor,
  byDay,
  wide,
  selected,
  onPickDay,
  onOpenDay,
  ...chip
}: ChipHandlers & {
  anchor: Date;
  byDay: Map<string, CalendarEvent[]>;
  wide: boolean;
  selected: Date;
  onPickDay: (d: Date) => void;
  onOpenDay: (d: Date) => void;
}) {
  const theme = useTheme();
  const today = fromKey(pacificToday());
  return (
    <View style={[styles.month, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
      <View style={[styles.monthRow, { borderColor: theme.backgroundSelected }]}>
        {WEEKDAYS.map((name) => (
          <ThemedText key={name} type="smallBold" themeColor="textSecondary" style={styles.monthHead}>
            {wide ? name : name[0]}
          </ThemedText>
        ))}
      </View>
      {monthWeeks(anchor).map((week, w) => (
        <View key={w} style={[styles.monthRow, { borderColor: theme.backgroundSelected }]}>
          {week.map((day) => {
            const key = dateKey(day);
            const dayEvents = byDay.get(key) ?? [];
            const inMonth = day.getMonth() === anchor.getMonth();
            const isToday = sameDay(day, today);
            const isSelected = sameDay(day, selected);
            const extra = dayEvents.length - CHIPS_PER_CELL;
            return (
              <View
                key={key}
                style={[
                  styles.monthCell,
                  wide ? styles.monthCellWide : styles.monthCellNarrow,
                  { borderColor: theme.backgroundSelected },
                  !inMonth && { backgroundColor: theme.backgroundElement },
                  isSelected && { backgroundColor: `${LINK}14` },
                ]}>
                {/* The whole cell picks the day; lesson chips sit on top of it (buttons can't nest on web). */}
                <PressScale
                  scaleTo={0.98}
                  containerStyle={StyleSheet.absoluteFill}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  aria-pressed={isSelected}
                  accessibilityLabel={`${formatLongDate(day)}, ${dayEvents.length} lesson${dayEvents.length === 1 ? '' : 's'}`}
                  onPress={() => onPickDay(day)}
                  style={StyleSheet.absoluteFill}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.dateNumber,
                    isToday && { backgroundColor: BLUE },
                    isSelected && !isToday && { borderWidth: BorderWidth, borderColor: LINK },
                    !wide && { alignSelf: 'center' },
                  ]}>
                  <ThemedText
                    type="smallBold"
                    themeColor={inMonth ? 'text' : 'textSecondary'}
                    style={isToday && { color: '#ffffff' }}>
                    {day.getDate()}
                  </ThemedText>
                </View>
                {wide ? (
                  <View style={styles.cellChips} pointerEvents="box-none">
                    {dayEvents.slice(0, CHIPS_PER_CELL).map((event) => (
                      <EventChip key={event.id} event={event} {...chip} />
                    ))}
                    {extra > 0 && (
                      <PressScale accessibilityRole="button" onPress={() => onOpenDay(day)}>
                        <ThemedText type="small" style={styles.more}>
                          +{extra} more
                        </ThemedText>
                      </PressScale>
                    )}
                  </View>
                ) : (
                  dayEvents.length > 0 && (
                    <>
                      <ThemedText style={[styles.countChip, { backgroundColor: theme.tintSoft, color: theme.tint }]} pointerEvents="none">
                        {dayEvents.length}
                      </ThemedText>
                      {/* One square-ended colour bar per lesson (up to four) along the bottom of the cell. */}
                      <View style={styles.bars} pointerEvents="none">
                        {dayEvents.slice(0, 4).map((event) => (
                          <View key={event.id} style={[styles.bar, { backgroundColor: EVENT_KINDS[event.kind].color }]} />
                        ))}
                      </View>
                    </>
                  )
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// ---- week ----------------------------------------------------------------------

function WeekColumns({
  anchor,
  byDay,
  onOpenDay,
  ...chip
}: ChipHandlers & { anchor: Date; byDay: Map<string, CalendarEvent[]>; onOpenDay: (d: Date) => void }) {
  const theme = useTheme();
  const today = fromKey(pacificToday());
  return (
    <View style={[styles.week, { borderColor: theme.backgroundSelected, backgroundColor: theme.background }]}>
      {weekDays(anchor).map((day) => {
        const dayEvents = byDay.get(dateKey(day)) ?? [];
        const isToday = sameDay(day, today);
        return (
          <View key={dateKey(day)} style={[styles.weekCol, { borderColor: theme.backgroundSelected }]}>
            <PressScale accessibilityRole="button" onPress={() => onOpenDay(day)} style={styles.weekHead}>
              <ThemedText type="small" themeColor="textSecondary">
                {WEEKDAYS[day.getDay()]}
              </ThemedText>
              <View style={[styles.dateNumber, isToday && { backgroundColor: BLUE }]}>
                <ThemedText type="smallBold" style={isToday && { color: '#ffffff' }}>
                  {day.getDate()}
                </ThemedText>
              </View>
            </PressScale>
            <View style={styles.weekChips}>
              {dayEvents.map((event) => (
                <EventChip key={event.id} event={event} tall {...chip} />
              ))}
              {dayEvents.length === 0 && (
                <ThemedText type="small" themeColor="textSecondary" style={styles.weekEmpty}>
                  —
                </ThemedText>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---- day list ------------------------------------------------------------------

/** A day's lessons as a list. Used under the month grid, in Day view, and in Week view on phones. */
function DayAgenda({
  day,
  events,
  onOpen,
  heading,
  compact,
}: {
  day: Date;
  events: CalendarEvent[];
  onOpen: (e: CalendarEvent) => void;
  heading?: boolean;
  compact?: boolean;
}) {
  return (
    <View style={styles.agenda}>
      {heading && (
        <ThemedText type="smallBold">
          {formatLongDate(day)}
          <ThemedText type="small" themeColor="textSecondary">
            {'  '}
            {events.length === 0 ? 'No lessons' : `${events.length} lesson${events.length === 1 ? '' : 's'}`}
          </ThemedText>
        </ThemedText>
      )}
      {events.length === 0 && !compact && (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing on this day. Use the arrows or pick another date.
        </ThemedText>
      )}
      {events.map((event) => (
        <EventRow key={event.id} event={event} onOpen={onOpen} />
      ))}
    </View>
  );
}

function EventRow({ event, onOpen }: { event: CalendarEvent; onOpen: (e: CalendarEvent) => void }) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);
  const { color } = EVENT_KINDS[event.kind];
  const split = event.title.indexOf(' with ');
  const who = split > 0 ? event.title.slice(0, split) : event.title;
  const withWhom = split > 0 ? event.title.slice(split + 1) : '';
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={`${formatShortTime(event.start)}, ${event.title}. Open details`}
      onPress={() => onOpen(event)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      scaleTo={0.98}
      style={[
        styles.row,
        { backgroundColor: hovered ? theme.backgroundSelected : theme.backgroundElement, borderLeftColor: color },
      ]}>
      <View style={styles.rowTime}>
        <ThemedText type="smallBold">{formatShortTime(event.start)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {event.lengthMinutes} min
        </ThemedText>
      </View>
      <View style={styles.rowBody}>
        {/* "Ellie Example with Coach Rowan Tide": the swimmer on one line, the instructor on the next, never cut off. */}
        <ThemedText type="smallBold">{who}</ThemedText>
        {!!withWhom && (
          <ThemedText type="small" themeColor="textSecondary">
            {withWhom}
          </ThemedText>
        )}
        <View style={styles.rowMeta}>
          <KindBadge event={event} />
          {event.slot.bookingType === 'recurring' && (
            <ThemedText type="small" themeColor="textSecondary">
              Weekly
            </ThemedText>
          )}
        </View>
      </View>
      <ThemedText style={[styles.chevron, { color: theme.textSecondary }]}>›</ThemedText>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.three },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  toolbarNarrow: { flexDirection: 'column', alignItems: 'stretch' },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: Radius.button,
    borderWidth: BorderWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonText: { fontSize: 24, lineHeight: 26 },
  todayButton: {
    borderWidth: BorderWidth,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.three,
    height: 44,
    justifyContent: 'center',
  },
  rangeLabel: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: 600,
    letterSpacing: -0.3,
    marginLeft: Spacing.two,
    flexShrink: 1,
  },
  segment: { flexDirection: 'row', borderRadius: Radius.input + 2, padding: 3 },
  segmentItem: {
    flex: 1,
    paddingVertical: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    borderRadius: Radius.input,
  },
  segmentCell: { flex: 1 },
  segmentItemSelected: { borderRadius: Radius.input, boxShadow: '0px 1px 3px rgba(31, 42, 68, 0.15)' },
  // The legend is a grid of equal boxes (two across on a phone), so no label is left alone on a line.
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  legendCell: { flexGrow: 1, flexBasis: 100 },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 40,
    paddingHorizontal: Spacing.two + Spacing.half,
    borderWidth: BorderWidth,
    borderRadius: Radius.small,
  },
  legendSwatch: { width: 12, height: 12, borderRadius: 2, borderWidth: BorderWidth },
  legendLabel: { flexShrink: 1 },
  month: { borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  monthRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  monthHead: { flex: 1, textAlign: 'center', paddingVertical: Spacing.two },
  monthCell: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    padding: Spacing.one,
    gap: Spacing.half,
  },
  monthCellWide: { minHeight: 104 },
  monthCellNarrow: { minHeight: 56, alignItems: 'center', paddingBottom: 10 },
  dateNumber: {
    minWidth: 26,
    height: 26,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
  },
  cellChips: { gap: 3 },
  more: { color: LINK, paddingHorizontal: Spacing.one },
  countChip: {
    minWidth: 20,
    paddingHorizontal: 3,
    borderRadius: 3,
    overflow: 'hidden',
    fontSize: 11,
    lineHeight: 16,
    fontWeight: 800,
    textAlign: 'center',
  },
  bars: { position: 'absolute', left: 3, right: 3, bottom: 3, flexDirection: 'row', gap: 2 },
  bar: { flex: 1, height: 4, borderRadius: 1 },
  chip: {
    borderLeftWidth: 3,
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.one + Spacing.half,
    paddingVertical: 2,
  },
  chipTall: { paddingVertical: Spacing.one },
  chipText: { fontSize: 12, lineHeight: 16, fontWeight: 600 },
  chipTime: { fontSize: 12, lineHeight: 16, fontWeight: 700 },
  chipSub: { fontSize: 11, lineHeight: 14 },
  week: { flexDirection: 'row', borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  weekCol: { flex: 1, flexBasis: 0, minWidth: 0, borderRightWidth: StyleSheet.hairlineWidth, minHeight: 220 },
  weekHead: { alignItems: 'center', paddingVertical: Spacing.two, gap: Spacing.half },
  weekChips: { gap: Spacing.one, padding: Spacing.one },
  weekEmpty: { textAlign: 'center' },
  agenda: { gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two + Spacing.half,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.input,
    borderLeftWidth: 4,
  },
  rowTime: { width: 64 },
  rowBody: { flex: 1, gap: Spacing.one },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  chevron: { fontSize: 24, lineHeight: 26 },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(31, 42, 68, 0.3)',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  summary: {
    borderRadius: Radius.card,
    borderWidth: BorderWidth,
    overflow: 'hidden',
    boxShadow: FloatingShadow,
  },
  summaryBar: { height: 4 },
  summaryBody: { padding: Spacing.three, gap: Spacing.one },
});
