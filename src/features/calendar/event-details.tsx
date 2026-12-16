import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { SlideInDown, ZoomIn } from 'react-native-reanimated';

import { Avatar } from '@/components/avatar';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, FloatingShadow, Radius, Spacing } from '@/constants/theme';
import { dollars, LESSON_TYPE_LABEL, lessonPrice } from '@/features/payments/price';
import { useProfilePhotos } from '@/features/profile/photo';
import { useTheme } from '@/hooks/use-theme';

import { formatLongDate, formatTimeRange } from './dates';
import { EVENT_KINDS, LEVEL_LABEL, PATH_LABEL, repeatText, type CalendarEvent } from './events';

/** Small label with a square colour edge, e.g. "Booked". Dark text so it stays readable on every colour. */
export function KindBadge({ event }: { event: CalendarEvent }) {
  const theme = useTheme();
  const { color, label } = EVENT_KINDS[event.kind];
  return (
    <View style={[styles.badge, { backgroundColor: `${color}1F`, borderColor: color }]}>
      <ThemedText type="smallBold" style={{ color: theme.text }}>
        {label}
      </ThemedText>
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
            entering={
              wide
                ? ZoomIn.duration(220).withInitialValues({ transform: [{ scale: 0.94 }] })
                : SlideInDown.duration(280)
            }
            style={[styles.sheet, wide ? styles.sheetWide : styles.sheetPhone, { backgroundColor: theme.background }]}>
            <View style={[styles.colorBar, { backgroundColor: EVENT_KINDS[event.kind].color }]} />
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
                  style={[styles.close, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText style={styles.closeText}>×</ThemedText>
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
                {EVENT_KINDS[event.kind].help}
              </ThemedText>

              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
                PEOPLE ON THIS LESSON
              </ThemedText>
              {event.instructor && (
                <PersonCard
                  role="Instructor"
                  name={event.instructor.name}
                  photo={photos[event.instructor.id] ?? event.instructor.photoUrl}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {event.instructor.bio}
                  </ThemedText>
                  <Detail label="Experience" value={`${event.instructor.yearsExperience} years`} />
                  <Detail
                    label="Teaches"
                    value={event.instructor.levelsTaught.map((l) => LEVEL_LABEL[l] ?? l).join(', ')}
                  />
                  <Detail
                    label="Ages"
                    value={`${event.instructor.preferredAges.min}–${event.instructor.preferredAges.max}`}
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
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  No swimmer is enrolled yet.
                </ThemedText>
              )}

              {event.request && showPeople(event) && (
                <>
                  <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
                    REQUEST
                  </ThemedText>
                  <View style={[styles.block, { backgroundColor: theme.backgroundElement }]}>
                    <Detail label="Status" value={EVENT_KINDS[event.kind].label} />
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

              {actions && <View style={styles.actions}>{actions(event, onClose)}</View>}
            </ScrollView>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(31, 42, 68, 0.35)' },
  backdropCenter: { alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  backdropBottom: { justifyContent: 'flex-end' },
  sheet: { overflow: 'hidden', maxHeight: '90%', boxShadow: FloatingShadow },
  sheetWide: { width: '100%', maxWidth: 520, borderRadius: Radius.sheet },
  sheetPhone: { width: '100%', borderTopLeftRadius: Spacing.four, borderTopRightRadius: Spacing.four },
  colorBar: { height: 6 },
  sheetContent: { padding: Spacing.four, gap: Spacing.three },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  title: { fontSize: 24, lineHeight: 30, fontWeight: 600, letterSpacing: -0.3 },
  close: { width: 32, height: 32, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 22, lineHeight: 24 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.small,
    borderWidth: 0,
    borderLeftWidth: 4,
  },
  block: { borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.one },
  detail: { flexDirection: 'row', gap: Spacing.two },
  detailLabel: { width: 90 },
  detailValue: { flex: 1 },
  sectionTitle: { marginTop: Spacing.one },
  person: { borderWidth: BorderWidth, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  personTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  actions: { gap: Spacing.two, marginTop: Spacing.one },
});
