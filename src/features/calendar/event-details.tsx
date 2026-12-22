import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, FloatingShadow, Motion, Radius, Spacing, Type } from '@/constants/theme';
import { dollars, LESSON_TYPE_LABEL, lessonPrice } from '@/features/payments/price';
import { useProfilePhotos } from '@/features/profile/photo';
import { useStatusColors, useTheme } from '@/hooks/use-theme';

import { formatLongDate, formatTimeRange, pacificNow } from './dates';
import { EVENT_KINDS, isDone, kindHelp, LEVEL_LABEL, PATH_LABEL, repeatText, useKindColors, type CalendarEvent } from './events';

/** Quiet status badge, e.g. "Booked": the status text/fill pair from the theme (at least 4.5:1). */
export function KindBadge({ event }: { event: CalendarEvent }) {
  const done = isDone(event, pacificNow());
  const neutral = useStatusColors().neutral;
  const kind = useKindColors()[event.kind];
  const { text, fill } = done ? neutral : kind;
  const label = done ? 'Done' : EVENT_KINDS[event.kind].label;
  return (
    <View style={[styles.badge, { backgroundColor: fill }]}>
      <ThemedText style={[styles.badgeText, { color: text }]}>{label}</ThemedText>
    </View>
  );
}

/** A labelled line of detail, e.g. "Phone   555-0101". */
function Detail({ label, value }: { label: string; value?: ReactNode }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <View style={styles.detail}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.detailLabel}>
        {label}
      </ThemedText>
      <ThemedText type="small" style={styles.detailValue}>
        {value}
      </ThemedText>
    </View>
  );
}

/** One person on the lesson: who they are and how to reach them. */
function PersonCard({ role, name, photo, children }: { role: string; name: string; photo?: string; children?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.person, { borderColor: theme.backgroundSelected }]}>
      <View style={styles.personTop}>
        <Avatar photo={photo} size={40} name={name} label={`${name}, ${role.toLowerCase()}`} />
        <View style={{ flex: 1 }}>
          <ThemedText type="smallBold">{name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {role}
          </ThemedText>
        </View>
      </View>
      {children}
    </View>
  );
}

export interface EventDetailsProps {
  event?: CalendarEvent;
  onClose: () => void;
  /**
   * Show the swimmer's and guardian's details. Families only see their own
   * swimmer; instructors and managers see everyone on the lesson.
   */
  showPeople: (event: CalendarEvent) => boolean;
  /** Buttons for this role, e.g. Request, Approve, Cancel. `close` hides the details, e.g. before opening another screen. */
  actions?: (event: CalendarEvent, close: () => void) => ReactNode;
}

/**
 * Everything about one lesson time: when, who is teaching, who is enrolled,
 * the request's progress, and what you can do next.
 */
export function EventDetails({ event, onClose, showPeople, actions }: EventDetailsProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const wide = width >= 640;
  const photos = useProfilePhotos();

  return (
    <Modal visible={!!event} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, wide ? styles.backdropCenter : styles.backdropBottom]}>
        <Pressable style={StyleSheet.absoluteFill} aria-hidden focusable={false} onPress={onClose} />
        {event && (
          <Animated.View
            entering={wide ? FadeIn.duration(Motion.sheet) : SlideInDown.duration(Motion.sheet)}
            style={[
              styles.sheet,
              wide ? styles.sheetWide : styles.sheetPhone,
              { backgroundColor: theme.background, borderColor: theme.backgroundSelected },
            ]}>
            <ScrollView contentContainerStyle={styles.sheetContent}>
              <View style={styles.headerRow}>
                <View style={{ flex: 1, gap: Spacing.one }}>
                  <KindBadge event={event} />
                  <ThemedText style={styles.title}>{event.title}</ThemedText>
                </View>
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={onClose}
                  hitSlop={10}
                  style={({ hovered }) => [styles.close, hovered && { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText themeColor="textSecondary" style={styles.closeText}>
                    ×
                  </ThemedText>
                </PressScale>
              </View>

              <View style={[styles.block, { backgroundColor: theme.backgroundElement }]}>
                <Detail label="Date" value={formatLongDate(event.start)} />
                <Detail label="Time" value={formatTimeRange(event.start, event.lengthMinutes)} />
                <Detail label="Length" value={`${event.lengthMinutes} minutes`} />
                <Detail
                  label="Lesson"
                  value={`${LESSON_TYPE_LABEL[event.slot.lessonType ?? 'private']}, ${dollars(
                    lessonPrice(event.instructor, event.slot.lessonType, event.slot.lengthMinutes).cents,
                  )} per person${event.slot.lessonType === 'semi-private' ? `, ${event.spotsLeft} of 2 places free` : ''}`}
                />
                <Detail label="Repeats" value={repeatText(event.slot)} />
                {event.occurrence.moved && (
                  <Detail label="This week" value={`Moved from ${formatLongDate(event.occurrence.date)}`} />
                )}
                <Detail label="Coach’s note" value={event.slot.note} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {kindHelp(event, pacificNow())}
              </ThemedText>

              {/* What you can do comes before the people, so it's on screen without scrolling on a phone. */}
              {actions && <View style={styles.actions}>{actions(event, onClose)}</View>}

              <ThemedText themeColor="textSecondary" style={styles.sectionTitle}>
                {event.request ? 'People on this lesson' : 'Instructor'}
              </ThemedText>
              {event.instructor && (
                <PersonCard
                  role="Instructor"
                  name={event.instructor.name}
                  photo={photos[event.instructor.id] ?? event.instructor.photoUrl}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {event.instructor.bio}
                  </ThemedText>
                  <Detail label="Experience" value={`${event.instructor.yearsExperience} year${event.instructor.yearsExperience === 1 ? '' : 's'}`} />
                  <Detail
                    label="Teaches"
                    value={event.instructor.levelsTaught.map((l) => LEVEL_LABEL[l] ?? l).join(', ')}
                  />
                  <Detail
                    label="Ages"
                    value={`${event.instructor.preferredAges.min} to ${event.instructor.preferredAges.max}`}
                  />
                </PersonCard>
              )}

              {event.request && showPeople(event) ? (
                <>
                  {event.people
                    .filter((p) => !p.theirs)
                    .map(({ request, swimmer }) => (
                      <PersonCard key={request.id} role="Swimmer" name={swimmer?.name ?? 'Swimmer'} photo={swimmer?.photoUrl}>
                        {swimmer && (
                          <>
                            <Detail label="Pronouns" value={swimmer.pronouns} />
                            <Detail label="Age" value={String(swimmer.age)} />
                            <Detail
                              label="Level"
                              value={
                                swimmer.assessedLevel
                                  ? `${LEVEL_LABEL[swimmer.assessedLevel]} (assessed)`
                                  : `${LEVEL_LABEL[swimmer.parentEstimatedLevel]} (parent's estimate)`
                              }
                            />
                            <Detail label="Experience" value={swimmer.experience} />
                            <Detail label="Goals" value={swimmer.goals} />
                            {/* The family's notes for the instructor: allergies, medical needs, fears. */}
                            <Detail label="Notes" value={swimmer.notes} />
                          </>
                        )}
                      </PersonCard>
                    ))}
                  {/* One card per family (siblings in a semi-private lesson share a parent). */}
                  {event.people
                    .filter((p, i, all) => !p.theirs && p.family && all.findIndex((q) => q.family?.id === p.family?.id) === i)
                    .map(({ family }) => (
                      <PersonCard
                        key={family!.id}
                        role="Parent or guardian"
                        name={family!.guardianName}
                        photo={photos[family!.id] ?? family!.photoUrl}>
                        <Detail label="Phone" value={family!.phone} />
                        <Detail label="Email" value={family!.email} />
                      </PersonCard>
                    ))}
                  {event.people.some((p) => p.theirs) && (
                    <ThemedText type="small" themeColor="textSecondary">
                      Another family has the other place in this lesson.
                    </ThemedText>
                  )}
                </>
              ) : event.request ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Another family has asked for this time.
                </ThemedText>
              ) : null}

              {event.request && showPeople(event) && (
                <>
                  <ThemedText themeColor="textSecondary" style={styles.sectionTitle}>
                    Request
                  </ThemedText>
                  <View style={[styles.block, { backgroundColor: theme.backgroundElement }]}>
                    <Detail label="Booked as" value={PATH_LABEL[event.request.path]} />
                    <Detail
                      label="Asked on"
                      value={new Date(event.request.createdAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    />
                  </View>
                </>
              )}
            </ScrollView>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(16, 24, 40, 0.4)' },
  backdropCenter: { alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  backdropBottom: { justifyContent: 'flex-end' },
  sheet: { overflow: 'hidden', maxHeight: '90%', borderWidth: BorderWidth, boxShadow: FloatingShadow },
  sheetWide: { width: '100%', maxWidth: 520, borderRadius: Radius.sheet },
  sheetPhone: { width: '100%', borderTopLeftRadius: Radius.sheet, borderTopRightRadius: Radius.sheet, borderBottomWidth: 0 },
  sheetContent: { padding: Spacing.four, gap: Spacing.three },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  title: { fontSize: 22, lineHeight: 28, fontWeight: 600, letterSpacing: -0.3 },
  close: { width: 44, height: 44, marginTop: -Spacing.two, marginRight: -Spacing.two, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 22, lineHeight: 24 },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.pill,
  },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: 500 },
  block: { borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.one },
  detail: { flexDirection: 'row', gap: Spacing.two },
  detailLabel: { width: 90, flexShrink: 0 },
  detailValue: { flex: 1, minWidth: 0 },
  sectionTitle: { ...Type.label, marginTop: Spacing.one },
  person: { borderWidth: BorderWidth, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  personTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  actions: { gap: Spacing.two, marginTop: Spacing.one },
});
