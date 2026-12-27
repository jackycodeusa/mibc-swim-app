import { useEffect, useRef, useState } from 'react';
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

import { BoxGrid, SelectMenu } from '@/components/controls';
import { useGrowing } from '@/components/grow';
import { Icon } from '@/components/icons';
import { LiftBox } from '@/components/lift-box';
import { PressScale, SlidingHighlight, useFrames } from '@/components/motion';
import { OnTop } from '@/components/on-top';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BorderWidth, ControlHeight, Radius, Scale, Spacing, Type, type StatusColor } from '@/constants/theme';
import { getInstructors } from '@/data/api';
import { useData } from '@/data/use-data';
import { useShadows, useTheme } from '@/hooks/use-theme';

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
import { EVENT_KINDS, shortName, summaryOf, useKindColors, type CalendarEvent, type EventKind } from './events';
import type { CalendarPaging } from './use-calendar-events';

/** Tap targets are 44px on a phone, in the app or its browser; a wide calendar on web gets a tighter row. */
const tapHeight = (wide: boolean) => (Platform.OS === 'web' && wide ? ControlHeight.mouse : ControlHeight.touch);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Calendars at least this wide show event names in the month grid; narrower ones show colour bars. */
const WIDE = 560;
const CHIPS_PER_CELL = 3;
const TOOLTIP_WIDTH = 280;
/** About the tallest a summary gets. With less than this below a lesson, it opens above. */
const TOOLTIP_ROOM = 280;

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
  /** Show a menu to see one instructor's times only (when there is more than one). */
  pickInstructor?: boolean;
  /** The instructor the menu starts on. */
  initialInstructorId?: string;
  /** The signed-in instructor: their own name is left off their own lessons. */
  ownInstructorId?: string;
  /** For the whole club's calendar (useClubCalendar): `events` holds only what shows, and this knows the rest. */
  paging?: CalendarPaging;
}

const EVERYONE = 'all';
const KINDS = Object.keys(EVENT_KINDS) as EventKind[];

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
export function EventCalendar({
  events: allEvents,
  loading,
  kinds,
  initialMode = 'month',
  pickInstructor,
  initialInstructorId,
  ownInstructorId,
  paging,
  ...details
}: EventCalendarProps) {
  const theme = useTheme();
  const kindColors = useKindColors();
  const [mode, setMode] = useState<CalendarMode>(initialMode);
  const [pickedDate, setPickedDate] = useState<Date>();
  const [openId, setOpenId] = useState<string>();
  const [hover, setHover] = useState<Hover>();
  const [preview, setPreview] = useState<CalendarEvent>();
  const [hidden, setHidden] = useState<Set<EventKind>>(new Set());
  const [width, setWidth] = useState(0);

  const [coachId, setCoachId] = useState(initialInstructorId ?? EVERYONE);

  const { data: instructors } = useData(() => (pickInstructor && paging ? getInstructors() : Promise.resolve([])), [pickInstructor && !!paging]);
  const coaches = !pickInstructor
    ? []
    : (paging
        ? (instructors ?? []).filter((i) => paging.coaches.includes(i.id)).map((i) => [i.id, i.name] as const)
        : [...new Map(allEvents.flatMap((e) => (e.instructor ? [[e.instructor.id, e.instructor.name] as const] : [])))]
      ).sort((a, b) => a[1].localeCompare(b[1]));
  // An instructor whose last time was just taken drops out of the list: show everyone again.
  const coach = coaches.find(([id]) => id === coachId);
  const events = coach ? allEvents.filter((e) => e.slot.instructorId === coach[0]) : allEvents;

  const wide = width >= WIDE;
  const visible = events.filter((e) => !hidden.has(e.kind));
  const byDay = groupByDay(visible);
  const legendKinds =
    kinds ??
    (Object.keys(EVENT_KINDS) as EventKind[]).filter((k) => (paging?.kinds ? paging.kinds.includes(k) : events.some((e) => e.kind === k)));
  const legendColumns = balancedColumns(legendKinds.map(legendLabel), width, wide);

  // Until someone moves the calendar, start on the first upcoming lesson.
  // The club's today (Pacific), not the device's, so it matches lesson times from any time zone.
  const todayKey = pacificToday();
  const firstUpcoming = paging ? paging.firstUpcoming : [...groupByDay(events).keys()].find((k) => k >= todayKey);
  const anchor = pickedDate ?? (firstUpcoming ? fromKey(firstUpcoming) : fromKey(todayKey));

  // The whole club's calendar loads what shows: say where they are.
  const onView = paging?.onView;
  const day = pickedDate && dateKey(pickedDate);
  const instructorId = coachId === EVERYONE ? undefined : coachId;
  useEffect(() => onView?.({ mode, day, instructorId }));

  /** How many lessons a day has of each kind, whether they're loaded or not. */
  const howMany = (key: string, kind: EventKind) =>
    paging ? (hidden.has(kind) ? 0 : (paging.counts[key]?.[kind] ?? 0)) : (byDay.get(key) ?? []).filter((e) => e.kind === kind).length;

  const openEvent = events.find((e) => e.id === openId);

  function open(event: CalendarEvent) {
    setHover(undefined);
    setPreview(undefined);
    setOpenId(event.id);
  }

  // The summary stays while the mouse moves onto it. Escape or scrolling puts it away.
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  function showHover(next?: Hover) {
    clearTimeout(leaving.current);
    if (next) setHover(next);
    else leaving.current = setTimeout(() => setHover(undefined), 200);
  }
  const hovering = !!hover;
  useEffect(() => {
    if (!hovering) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setHover(undefined);
    // Scrolling moves the lesson away from under it.
    const onScroll = () => setHover(undefined);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [hovering]);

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

  const coachPicker = coaches.length > 1 && (
    <View style={wide && styles.coachWide}>
      <SelectMenu
        title="Instructor"
        searchPlaceholder="Search instructors"
        options={[{ value: EVERYONE, label: 'All instructors' }, ...coaches.map(([value, label]) => ({ value, label }))]}
        value={coach?.[0] ?? EVERYONE}
        onChange={(id) => {
          setCoachId(id);
          // Jump to that instructor's next lesson.
          setPickedDate(undefined);
        }}
      />
    </View>
  );

  const chipHandlers = {
    ownInstructorId,
    onOpen: open,
    onHover: showHover,
    onPreview: setPreview,
  };

  return (
    <View style={styles.root} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {/* Toolbar: arrows, Today, the range, and the layout switch. */}
      {/* On a narrow screen the month or week gets its own line above the arrows, so it never cuts off. */}
      <View style={[styles.toolbar, !wide && styles.toolbarNarrow]}>
        {!wide && (
          <ThemedText role="heading" aria-level={2} style={styles.rangeLabel}>
            {rangeLabel(anchor, mode)}
          </ThemedText>
        )}
        <View style={styles.navRow}>
          <IconButton icon="chevron-left" tap={tapHeight(wide)} accessibilityLabel="Previous" onPress={() => setPickedDate((cur) => step(cur ?? anchor, mode, -1))} />
          <PressScale
            accessibilityRole="button"
            onPress={() => setPickedDate(fromKey(pacificToday()))}
            style={({ hovered }) => [
              styles.todayButton,
              { height: tapHeight(wide), borderColor: theme.controlBorder, backgroundColor: theme.background },
              hovered && { backgroundColor: theme.backgroundElement },
            ]}>
            <ThemedText type="smallBold">Today</ThemedText>
          </PressScale>
          <IconButton icon="chevron-right" tap={tapHeight(wide)} accessibilityLabel="Next" onPress={() => setPickedDate((cur) => step(cur ?? anchor, mode, 1))} />
          {wide && (
            <ThemedText role="heading" aria-level={2} style={[styles.rangeLabel, styles.rangeLabelWide]}>
              {rangeLabel(anchor, mode)}
            </ThemedText>
          )}
        </View>
        <View style={wide && styles.toolbarEnd}>
          {wide && coachPicker}
          <ModeSwitch mode={mode} onChange={setMode} tap={tapHeight(wide)} />
        </View>
      </View>
      {!wide && coachPicker}

      {legendKinds.length > 1 && (
        <View style={[styles.legend, !wide && styles.legendNarrow]}>
          {legendKinds.map((kind) => {
            const off = hidden.has(kind);
            const color = kindColors[kind].bar;
            const label = legendLabel(kind);
            return (
              <PressScale
                key={kind}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !off }}
                aria-checked={!off}
                accessibilityLabel={`Show ${label}`}
                onPress={() => toggleKind(kind)}
                containerStyle={legendColumns ? { width: `${100 / legendColumns}%` } : undefined}
                style={({ hovered }) => [
                  styles.legendItem,
                  { minHeight: tapHeight(wide) },
                  !wide && styles.legendItemNarrow,
                  hovered && { backgroundColor: theme.backgroundElement },
                ]}>
                {/* Drawn like the chips it stands for, and faint when hidden. */}
                <LegendMark label={label} color={color} off={off} />
                <ThemedText
                  themeColor={off ? 'textSecondary' : 'text'}
                  style={[styles.legendLabel, off && styles.legendLabelOff]}>
                  {label}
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
            howMany={howMany}
            {...chipHandlers}
          />
          <DayAgenda
            day={anchor}
            events={byDay.get(dateKey(anchor)) ?? []}
            onOpen={open}
            ownInstructorId={ownInstructorId}
            heading
            howMany={howMany}
            onMore={paging?.onMore}
          />
        </>
      )}

      {mode === 'week' &&
        (wide ? (
          <WeekColumns anchor={anchor} byDay={byDay} onOpenDay={(d) => pickDay(d, 'day')} onMore={paging?.onMore} {...chipHandlers} />
        ) : (
          weekDays(anchor).map((day) => (
            <DayAgenda
              key={dateKey(day)}
              day={day}
              events={byDay.get(dateKey(day)) ?? []}
              onOpen={open}
              ownInstructorId={ownInstructorId}
              heading
              compact
              howMany={howMany}
              onMore={paging?.onMore}
            />
          ))
        ))}

      {mode === 'day' && (
        <DayAgenda
          day={anchor}
          events={byDay.get(dateKey(anchor)) ?? []}
          onOpen={open}
          ownInstructorId={ownInstructorId}
          howMany={howMany}
          onMore={paging?.onMore}
        />
      )}

      {hover && Platform.OS === 'web' && <HoverCard hover={hover} showPeople={details.showPeople} onHover={showHover} onOpen={open} />}

      {/* Press-and-hold preview on phones. */}
      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(undefined)} aria-label={preview?.title}>
        <Pressable style={[styles.previewBackdrop, { backgroundColor: theme.scrim }]} onPress={() => setPreview(undefined)}>
          {preview && (
            <PressScale onPress={() => open(preview)}>
              <EventSummary event={preview} showPeople={details.showPeople} hint="Tap for full details" />
            </PressScale>
          )}
        </Pressable>
      </Modal>

      <EventDetails event={openEvent} onClose={() => setOpenId(undefined)} {...details} />
    </View>
  );
}

// ---- legend -------------------------------------------------------------------

/** The legend says "Pending" for short; elsewhere the status keeps its full name. */
function legendLabel(kind: EventKind) {
  return kind === 'pending' ? 'Pending' : EVENT_KINDS[kind].label;
}

/**
 * On a narrow calendar, how many legend items to put on each line so a wrap
 * never leaves one item alone on the last line (4 items wrap 2 + 2, 5 wrap
 * 3 + 2). Undefined when they all fit on one line, or on a wide calendar.
 */
function balancedColumns(labels: string[], width: number, wide: boolean): number | undefined {
  if (wide || width <= 0 || labels.length < 2) return undefined;
  // Dot, gaps and padding (about 28px) plus roughly 7.5px a character at 13px.
  const sizes = labels.map((l) => 28 + l.length * 7.5);
  const total = sizes.reduce((sum, w) => sum + w, 0);
  if (total <= width) return undefined;
  const widest = Math.max(...sizes);
  for (let lines = Math.ceil(total / width); lines < labels.length; lines++) {
    const columns = Math.ceil(labels.length / lines);
    if (widest <= width / columns) return columns;
  }
  return 1;
}

// ---- toolbar pieces ----------------------------------------------------------

function IconButton({
  icon,
  tap,
  accessibilityLabel,
  onPress,
}: {
  icon: 'chevron-left' | 'chevron-right';
  tap: number;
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
      style={({ hovered }) => [
        styles.iconButton,
        { width: tap, height: tap, borderColor: theme.controlBorder, backgroundColor: theme.background },
        hovered && { backgroundColor: theme.backgroundElement },
      ]}>
      <Icon name={icon} color={theme.text} />
    </PressScale>
  );
}

/** Month / Week / Day switch. */
function ModeSwitch({ mode, onChange, tap }: { mode: CalendarMode; onChange: (m: CalendarMode) => void; tap: number }) {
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
        style={[styles.segmentItemSelected, { backgroundColor: theme.raised, borderColor: theme.glassBorder }]}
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
              style={[styles.segmentItem, { minHeight: tap - Spacing.two }]}>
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
  ownInstructorId?: string;
}

/**
 * How a chip and its legend mark are drawn. Each status has its own shape as
 * well as its colour, so nobody has to tell two blues apart: open is an empty
 * outline, pending a dashed one, approved is filled in, and booked has a thick edge.
 */
function chipLook(kind: EventKind, color: StatusColor): ViewStyle {
  if (kind === 'open') return { backgroundColor: 'transparent', borderColor: color.bar };
  if (kind === 'pending') return { backgroundColor: 'transparent', borderColor: color.bar, borderStyle: 'dashed' };
  if (kind === 'booked') return { backgroundColor: color.fill, borderColor: color.fill, borderLeftColor: color.bar, borderLeftWidth: 4 };
  return { backgroundColor: color.fill, borderColor: color.bar };
}

/** The little drawing beside a legend item: the same shape as its chips. */
function LegendMark({ label, color, off }: { label: string; color: string; off: boolean }) {
  const kindColors = useKindColors();
  const kind = KINDS.find((k) => legendLabel(k) === label);
  return (
    <View
      style={[styles.legendMark, kind ? chipLook(kind, kindColors[kind]) : { backgroundColor: off ? 'transparent' : color, borderColor: color }, off && styles.legendMarkOff]}
    />
  );
}

/** What a calendar cell says: the swimmer, or for an open time whose it is ("Rowan"). */
function chipLabel(event: CalendarEvent, ownInstructorId?: string) {
  const theirs = event.instructor && event.slot.instructorId !== ownInstructorId;
  if (event.kind === 'open' && event.label === 'Open' && theirs) return shortName(event.instructor!.name);
  // Grey and rare, so it says what it is.
  return event.kind === 'trade' ? `${event.label}, up for grabs` : event.label;
}

/** The instructor's name for the second line of a chip, unless the chip says it already or it's the viewer. */
function chipCoach(event: CalendarEvent, ownInstructorId?: string) {
  if (!event.instructor || event.slot.instructorId === ownInstructorId) return '';
  const name = event.instructor.name.replace(/^Coach\s+/i, '');
  return chipLabel(event, ownInstructorId).includes(shortName(name)) ? '' : `, ${name}`;
}

/** A small colored block for one lesson: "4 PM Ellie". */
function EventChip({
  event,
  tall,
  onOpen,
  onHover,
  onPreview,
  ownInstructorId,
}: ChipHandlers & { event: CalendarEvent; tall?: boolean }) {
  const [hovered, setHovered] = useState(false);
  const color = useKindColors()[event.kind];
  const time = formatShortTime(event.start);
  const text = chipLabel(event, ownInstructorId);
  const length = `${event.lengthMinutes} min${chipCoach(event, ownInstructorId)}`;

  function hoverIn(e: MouseEvent) {
    setHovered(true);
    const target = e.currentTarget as unknown as { getBoundingClientRect?: () => DOMRect } | null;
    const rect = target?.getBoundingClientRect?.();
    const x = rect ? rect.left : e.nativeEvent.clientX;
    const bottom = rect ? rect.bottom : e.nativeEvent.clientY;
    const top = rect ? rect.top : e.nativeEvent.clientY;
    const viewH = typeof window !== 'undefined' ? window.innerHeight : 800;
    const above = bottom + TOOLTIP_ROOM > viewH && top > viewH - bottom;
    onHover({ event, x, y: above ? top : bottom, above });
  }

  return (
    <PressScale
      accessibilityRole="button"
      // Starts with the words on the chip, so voice control finds it by what it says.
      accessibilityLabel={`${time} ${text}${tall ? ` ${length}` : ''}. ${event.title}, ${EVENT_KINDS[event.kind].label}`}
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
          ...chipLook(event.kind, color),
          ...(hovered && { backgroundColor: color.boxHover, borderColor: color.bar }),
        },
        Platform.OS === 'web' && ({ cursor: 'pointer' } as ViewStyle),
      ]}>
      <ThemedText numberOfLines={2} style={[styles.chipText, { color: color.text }]}>
        <ThemedText style={[styles.chipTime, { color: color.text }]}>{time} </ThemedText>
        {text}
      </ThemedText>
      {tall && (
        <ThemedText numberOfLines={1} style={[styles.chipSub, { color: color.text }]}>
          {length}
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
  const shadows = useShadows();
  const people = event.request && showPeople(event);
  return (
    <ThemedView style={[styles.summary, { borderColor: theme.glassBorder, boxShadow: shadows.floating }]}>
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
        {event.slot.note && (
          <ThemedText type="small" themeColor="textSecondary">
            “{event.slot.note}”
          </ThemedText>
        )}
        <ThemedText type="small" style={{ color: theme.link }}>
          {hint}
        </ThemedText>
      </View>
    </ThemedView>
  );
}

function HoverCard({
  hover,
  showPeople,
  onHover,
  onOpen,
}: {
  hover: Hover;
  showPeople: (e: CalendarEvent) => boolean;
  onHover: (next?: Hover) => void;
  onOpen: (e: CalendarEvent) => void;
}) {
  const viewW = typeof window !== 'undefined' ? window.innerWidth : 1000;
  const viewH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(8, Math.min(hover.x, viewW - TOOLTIP_WIDTH - 8));
  const position = hover.above ? { bottom: viewH - hover.y + 6 } : { top: hover.y + 6 };
  return (
    <OnTop>
      <View
        {...({ onClick: () => onOpen(hover.event) } as object)}
        onPointerEnter={() => onHover(hover)}
        onPointerLeave={() => onHover()}
        style={[{ position: 'fixed', left, width: TOOLTIP_WIDTH, zIndex: 1000 } as unknown as ViewStyle, position]}>
        <EventSummary event={hover.event} showPeople={showPeople} hint="Click for full details" />
      </View>
    </OnTop>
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
  howMany,
  ...chip
}: ChipHandlers & {
  anchor: Date;
  byDay: Map<string, CalendarEvent[]>;
  wide: boolean;
  selected: Date;
  onPickDay: (d: Date) => void;
  onOpenDay: (d: Date) => void;
  howMany: (day: string, kind: EventKind) => number;
}) {
  const theme = useTheme();
  const shadows = useShadows();
  const kindColors = useKindColors();
  const today = fromKey(pacificToday());
  return (
    <View style={[styles.month, { borderColor: theme.glassBorder, backgroundColor: theme.glass, boxShadow: shadows.box }]}>
      <View style={[styles.monthRow, { borderColor: theme.backgroundSelected }]}>
        {WEEKDAYS.map((name) => (
          <ThemedText
            key={name}
            themeColor="textSecondary"
            style={[styles.monthHead, wide ? Type.label : styles.monthHeadNarrow]}>
            {wide ? name : name.slice(0, 2)}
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
            const extra = KINDS.reduce((sum, kind) => sum + howMany(key, kind), 0) - CHIPS_PER_CELL;
            return (
              <View
                key={key}
                style={[
                  styles.monthCell,
                  wide ? styles.monthCellWide : styles.monthCellNarrow,
                  { borderColor: theme.backgroundSelected },
                  !inMonth && { backgroundColor: theme.recessed },
                ]}>
                {/* The whole cell picks the day; lesson chips sit on top of it (buttons can't nest on web). */}
                <PressScale
                  containerStyle={StyleSheet.absoluteFill}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  aria-pressed={isSelected}
                  accessibilityLabel={`${formatLongDate(day)}, ${summaryOf((kind) => howMany(key, kind))}`}
                  onPress={() => onPickDay(day)}
                  style={({ hovered }) => [
                    StyleSheet.absoluteFill,
                    !wide && isSelected && { backgroundColor: theme.tintSoft },
                    hovered && !isSelected && { backgroundColor: theme.recessed },
                    // An edge, not a fill: the lesson chips on top are pale fills themselves.
                    wide && isSelected && [styles.selectedCell, { borderColor: theme.tint }],
                  ]}
                />
                <View
                  pointerEvents="none"
                  style={[
                    styles.dateNumber,
                    isToday && { backgroundColor: theme.tint },
                    !wide && { alignSelf: 'center' },
                  ]}>
                  <ThemedText
                    themeColor={inMonth ? 'text' : 'textTertiary'}
                    style={[
                      styles.dateText,
                      (isToday || isSelected) && styles.dateTextStrong,
                      isSelected && !isToday && { color: theme.link },
                      isToday && { color: theme.onTint },
                    ]}>
                    {day.getDate()}
                  </ThemedText>
                </View>
                {wide ? (
                  <View style={styles.cellChips} pointerEvents="box-none">
                    {dayEvents.slice(0, CHIPS_PER_CELL).map((event) => (
                      <EventChip key={event.id} event={event} {...chip} />
                    ))}
                    {extra > 0 && (
                      <PressScale accessibilityRole="button" onPress={() => onOpenDay(day)} style={styles.moreButton}>
                        <ThemedText themeColor="link" style={styles.more}>
                          +{extra} more
                        </ThemedText>
                      </PressScale>
                    )}
                  </View>
                ) : (
                  dayEvents.length > 0 && (
                    // One colour bar per lesson (up to four) along the bottom of the cell; the day's list sits below the grid.
                    <View style={styles.bars} pointerEvents="none">
                      {dayEvents.slice(0, 4).map((event) => (
                        <View key={event.id} style={[styles.bar, { backgroundColor: kindColors[event.kind].bar }]} />
                      ))}
                    </View>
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
  onMore,
  ...chip
}: ChipHandlers & { anchor: Date; byDay: Map<string, CalendarEvent[]>; onOpenDay: (d: Date) => void; onMore?: () => void }) {
  // The columns are as long as the busiest day.
  const longest = Math.max(...weekDays(anchor).map((day) => byDay.get(dateKey(day))?.length ?? 0));
  const { count, attach, onLayout } = useGrowing(longest, onMore);
  const theme = useTheme();
  const shadows = useShadows();
  const today = fromKey(pacificToday());
  return (
    <View ref={attach} onLayout={onLayout} style={[styles.week, { borderColor: theme.glassBorder, backgroundColor: theme.glass, boxShadow: shadows.box }]}>
      {weekDays(anchor).map((day) => {
        const dayEvents = byDay.get(dateKey(day)) ?? [];
        const isToday = sameDay(day, today);
        return (
          <View key={dateKey(day)} style={[styles.weekCol, { borderColor: theme.backgroundSelected }]}>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={`${WEEKDAYS[day.getDay()]} ${day.getDate()}, ${formatLongDate(day)}`}
              onPress={() => onOpenDay(day)}
              style={({ hovered }) => [styles.weekHead, hovered && { backgroundColor: theme.backgroundElement }]}>
              <ThemedText themeColor="textSecondary" style={Type.label}>
                {WEEKDAYS[day.getDay()]}
              </ThemedText>
              <View style={[styles.dateNumber, isToday && { backgroundColor: theme.tint }]}>
                <ThemedText style={[styles.dateText, styles.dateTextStrong, isToday && { color: theme.onTint }]}>
                  {day.getDate()}
                </ThemedText>
              </View>
            </PressScale>
            <View style={styles.weekChips}>
              {dayEvents.slice(0, count).map((event) => (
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
  ownInstructorId,
  howMany,
  onMore,
}: {
  day: Date;
  events: CalendarEvent[];
  onOpen: (e: CalendarEvent) => void;
  heading?: boolean;
  compact?: boolean;
  ownInstructorId?: string;
  howMany: (day: string, kind: EventKind) => number;
  onMore?: () => void;
}) {
  return (
    <View style={styles.agenda}>
      {heading && (
        <ThemedText role="heading" aria-level={3} type="smallBold">
          {formatLongDate(day)}
          <ThemedText type="small" themeColor="textSecondary">
            {'  '}
            {summaryOf((kind) => howMany(dateKey(day), kind))}
          </ThemedText>
        </ThemedText>
      )}
      {events.length === 0 && !compact && (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing on this day. Use the arrows or pick another date.
        </ThemedText>
      )}
      {events.length > 0 && (
        <BoxGrid min={220} label={`Lessons on ${formatLongDate(day)}`} onMore={onMore}>
          {events.map((event) => (
            <EventBox key={event.id} event={event} onOpen={onOpen} own={event.slot.instructorId === ownInstructorId} />
          ))}
        </BoxGrid>
      )}
    </View>
  );
}

function EventBox({ event, onOpen, own }: { event: CalendarEvent; onOpen: (e: CalendarEvent) => void; own: boolean }) {
  const color = useKindColors()[event.kind];
  const split = event.title.indexOf(' with ');
  const who = split > 0 ? event.title.slice(0, split) : event.title;
  const withWhom = split > 0 && !own ? event.title.slice(split + 1) : '';
  return (
    <LiftBox
      onPress={() => onOpen(event)}
      color={color}
      containerStyle={styles.eventBox}
      style={styles.eventBody}>
      <View style={styles.eventTop}>
        <ThemedText style={Type.cardTitle}>{formatShortTime(event.start)}</ThemedText>
        <KindBadge event={event} />
      </View>
      {/* "Ellie Example with Coach Rowan Tide": the swimmer on one line, the instructor on the next, never cut off. */}
      <ThemedText type="smallBold">{who}</ThemedText>
      {!!withWhom && (
        <ThemedText type="small" themeColor="textSecondary">
          {withWhom}
        </ThemedText>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {event.lengthMinutes} min{event.slot.bookingType === 'recurring' ? ', weekly' : ''}
      </ThemedText>
    </LiftBox>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.three },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  toolbarEnd: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  coachWide: { width: 192 },
  toolbarNarrow: { flexDirection: 'column', alignItems: 'stretch' },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  iconButton: {
    borderRadius: Radius.button,
    borderWidth: BorderWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayButton: {
    borderWidth: BorderWidth,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
  },
  rangeLabel: { ...Scale.title, fontWeight: 600 },
  rangeLabelWide: { marginLeft: Spacing.two, flexShrink: 1 },
  segment: { flexDirection: 'row', borderRadius: Radius.card / 2 + Spacing.one, padding: Spacing.one },
  segmentItem: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    borderRadius: Radius.input,
  },
  segmentCell: { flex: 1 },
  segmentItemSelected: { borderRadius: Radius.input, borderWidth: BorderWidth, boxShadow: '0px 1px 3px rgba(40, 43, 115, 0.16)' },
  // The legend is a quiet row of dot + label filters. Each keeps a full tap height on phones.
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.one, rowGap: 0, marginVertical: -Spacing.one },
  legendNarrow: { columnGap: 0, marginHorizontal: -Spacing.one },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.small,
  },
  legendItemNarrow: { gap: Spacing.one, paddingHorizontal: Spacing.one },
  legendMark: { width: 16, height: 12, borderRadius: 3, borderWidth: BorderWidth },
  legendMarkOff: { opacity: 0.4 },
  legendLabel: { ...Scale.caption, fontWeight: 500 },
  legendLabelOff: { textDecorationLine: 'line-through' },
  month: { borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  monthRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  monthHead: { flex: 1, textAlign: 'center', paddingVertical: Spacing.two },
  monthHeadNarrow: { ...Scale.caption, fontWeight: 500 },
  monthCell: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    padding: Spacing.one,
    gap: Spacing.one,
  },
  selectedCell: { borderWidth: 1.5 },
  monthCellWide: { minHeight: 104 },
  monthCellNarrow: { minHeight: 56, alignItems: 'center', paddingBottom: Spacing.two },
  dateNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateText: { ...Scale.caption, fontWeight: 400, fontVariant: ['tabular-nums'] },
  dateTextStrong: { fontWeight: 600 },
  cellChips: { gap: Spacing.one },
  moreButton: { alignSelf: 'flex-start', borderRadius: Radius.small, minHeight: 24, justifyContent: 'center' },
  more: { ...Scale.caption, fontWeight: 500, paddingHorizontal: Spacing.one },
  bars: { position: 'absolute', left: 4, right: 4, bottom: 4, flexDirection: 'row', gap: 2 },
  bar: { flex: 1, height: 3, borderRadius: 1.5 },
  chip: {
    borderWidth: BorderWidth,
    borderRadius: 4,
    paddingHorizontal: Spacing.one,
    // Never under 24 tall, so it can be hit with an unsteady hand.
    minHeight: 24,
    justifyContent: 'center',
    paddingVertical: Spacing.one / 2,
  },
  chipTall: { paddingVertical: Spacing.one },
  chipText: { ...Scale.caption, fontWeight: 500 },
  chipTime: { ...Scale.caption, fontWeight: 400 },
  chipSub: { ...Scale.caption },
  week: { flexDirection: 'row', borderWidth: BorderWidth, borderRadius: Radius.card, overflow: 'hidden' },
  weekCol: { flex: 1, flexBasis: 0, minWidth: 0, borderRightWidth: StyleSheet.hairlineWidth, minHeight: 220 },
  weekHead: { alignItems: 'center', paddingVertical: Spacing.two, gap: Spacing.one },
  weekChips: { gap: Spacing.one, padding: Spacing.one },
  weekEmpty: { textAlign: 'center' },
  agenda: { gap: Spacing.two },
  eventBox: { flexGrow: 1 },
  eventBody: { gap: Spacing.one },
  eventTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  previewBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.four,
  },
  summary: {
    borderRadius: Radius.card,
    borderWidth: BorderWidth,
    overflow: 'hidden',
  },
  summaryBody: { padding: Spacing.three, gap: Spacing.one },
});
