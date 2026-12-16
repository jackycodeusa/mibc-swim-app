import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BoxGrid, Fact } from '@/components/controls';
import { Avatar } from '@/components/profile-menu';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, CardShadow, Radius, Spacing, StatusColors } from '@/constants/theme';
import { describeAvailability } from '@/features/availability/availability';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor } from '@/types/booking';

/**
 * One instructor on the manager's Requests tab: photo, name and profile at the
 * top, then that instructor's waiting requests (passed in as children).
 * Pass no instructor for requests that any eligible instructor can take.
 */
export function InstructorCard({
  instructor,
  waiting,
  children,
}: {
  instructor?: Instructor;
  waiting: number;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const name = instructor?.name ?? 'Any instructor';
  const inactive = !!instructor && !instructor.active;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.background, borderColor: theme.backgroundSelected, boxShadow: CardShadow },
      ]}>
      <View style={styles.top}>
        <Avatar photo={instructor?.photoUrl} size={48} name={instructor ? name : undefined} label={name} />
        <View style={styles.who}>
          <ThemedText style={styles.name} numberOfLines={2}>
            {name.replace(/^Coach\s+/i, '')}
          </ThemedText>
          <ThemedText
            style={[
              styles.badge,
              waiting
                ? { backgroundColor: StatusColors.pending.fill, color: StatusColors.pending.text }
                : { backgroundColor: StatusColors.neutral.fill, color: StatusColors.neutral.text },
            ]}>
            {waiting ? `${waiting} waiting` : 'No requests'}
          </ThemedText>
        </View>
      </View>
      {inactive && (
        <View style={[styles.notice, { backgroundColor: StatusColors.neutral.fill }]}>
          <View style={[styles.noticeDot, { backgroundColor: StatusColors.neutral.bar }]} />
          <ThemedText type="smallBold" style={{ color: StatusColors.neutral.text }}>
            Not taking students
          </ThemedText>
        </View>
      )}

      <View style={styles.profile}>
        {instructor ? (
          <>
            <Fact label="Experience" value={`${instructor.yearsExperience} year${instructor.yearsExperience === 1 ? '' : 's'}`} />
            <Fact label="Ages" value={`${instructor.preferredAges.min} to ${instructor.preferredAges.max}`} />
            <Fact label="Levels" value={instructor.levelsTaught.map((l) => LEVEL_LABEL[l] ?? l).join(', ')} />
            <Fact
              label="Available"
              value={instructor.availability?.length ? describeAvailability(instructor.availability).join('\n') : 'No set hours'}
            />
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Families who are happy with any eligible instructor
          </ThemedText>
        )}
      </View>

      {/* Requests and their Approve / Deny buttons sit at the bottom of every card, lined up across the row. */}
      <View style={{ flex: 1 }} />
      <View style={[styles.requests, { borderTopColor: theme.backgroundSelected }]}>
        {waiting > 0 ? (
          children
        ) : (
          <ThemedText type="small" themeColor="textSecondary" style={styles.none}>
            Nothing waiting for review.
          </ThemedText>
        )}
      </View>
    </View>
  );
}

/** Instructor cards as same-size boxes side by side on a computer, stacked on a phone. */
export function CardGrid({ children }: { children: ReactNode }) {
  return (
    <BoxGrid min={300} minHeight={230}>
      {children}
    </BoxGrid>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderWidth: BorderWidth,
    borderRadius: Radius.card,
    padding: Spacing.four - Spacing.one,
    gap: Spacing.three - Spacing.one,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - Spacing.one },
  who: { flex: 1, gap: Spacing.one, alignItems: 'flex-start' },
  name: { fontSize: 18, lineHeight: 24, fontWeight: 600, letterSpacing: -0.15 },
  badge: {
    fontSize: 12,
    lineHeight: 20,
    fontWeight: 600,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.small,
    paddingVertical: Spacing.one + Spacing.half,
    paddingHorizontal: Spacing.two + Spacing.one,
  },
  noticeDot: { width: 8, height: 8, borderRadius: 4 },
  profile: { gap: Spacing.half },
  requests: { borderTopWidth: BorderWidth, paddingTop: Spacing.two, gap: Spacing.two },
  none: { paddingTop: Spacing.one },
});
