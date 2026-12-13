import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Card, List, ListRow, Section } from '@/components/basics';
import { Avatar } from '@/components/profile-menu';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getInstructors, getLessonRecords, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { formatLongDate } from '@/features/calendar/dates';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { Tag } from '@/features/vouchers/tag';

/** One card per child: age, level, instructor and lessons so far, with a link to edit their details. */
export function MySwimmers({ familyId }: { familyId: string }) {
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  return (
    <Section title="My swimmers" hint="Your kids, their level and their instructor. Open one to change their details.">
      {!swimmers && <ThemedText themeColor="textSecondary">Loading…</ThemedText>}
      <View style={styles.grid}>
        {swimmers?.map((s) => {
          const level = s.assessedLevel ?? s.parentEstimatedLevel;
          const coach = instructors?.find((i) => i.id === s.assignedInstructorId)?.name;
          const lessons = records?.filter((x) => x.swimmerId === s.id && x.attendance === 'attended').length ?? 0;
          return (
            <View key={s.id} style={styles.cell}>
              <Card>
                <View style={styles.top}>
                  <Avatar photo={s.photoUrl} size={48} label={`${s.name}'s picture`} />
                  <View style={{ flex: 1 }}>
                    <ThemedText type="smallBold">{s.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      Age {s.age}
                      {s.pronouns ? ` · ${s.pronouns}` : ''}
                    </ThemedText>
                  </View>
                </View>
                <View style={styles.tags}>
                  <Tag label={LEVEL_LABEL[level] ?? level} tone="done" />
                  {s.onWaitlist && <Tag label="On the waitlist" tone="waiting" />}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {coach ? `Instructor: ${coach}` : 'No regular instructor yet'} · {lessons} lesson{lessons === 1 ? '' : 's'} so far
                </ThemedText>
                <Button
                  title="Edit details"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/family/student', params: { swimmerId: s.id } })}
                />
              </Card>
            </View>
          );
        })}
      </View>
    </Section>
  );
}

/** Every lesson an instructor wrote up for this family, newest first, with skills and notes. */
export function PastLessons({ familyId }: { familyId: string }) {
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: records } = useData(() => getLessonRecords({ familyId }), [familyId]);
  const list = [...(records ?? [])].sort((a, b) => b.lessonAt.localeCompare(a.lessonAt));
  const name = (id: string) => swimmers?.find((s) => s.id === id)?.name.split(' ')[0] ?? 'Swimmer';
  const coach = (id?: string) => instructors?.find((i) => i.id === id)?.name ?? 'Instructor';
  return (
    <Section title="Previous lessons" hint="What each lesson covered, from your instructor’s slip.">
      <List empty={records ? 'No lessons yet. They show here after your instructor fills out the slip.' : 'Loading…'}>
        {list.map((x, i) => (
          <ListRow
            key={x.id}
            first={i === 0}
            title={`${name(x.swimmerId)} · ${formatLongDate(x.lessonAt)}`}
            detail={[
              `With ${coach(x.instructorId)} · ${x.lengthMinutes} min`,
              x.attendance === 'no-show' ? 'Didn’t come' : LEVEL_LABEL[x.levelWorkedOn],
              x.skills.length ? x.skills.join(', ') : '',
              x.notes ? `“${x.notes}”` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            right={
              x.signedAt ? (
                <Tag label="Signed" tone="done" />
              ) : (
                <Button
                  title="Sign"
                  onPress={() => router.push({ pathname: '/family/sign-lesson', params: { recordId: x.id } })}
                />
              )
            }
          />
        ))}
      </List>
    </Section>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  cell: { flexGrow: 1, flexBasis: 280 },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + Spacing.one },
  tags: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
});
