import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { BoxGrid, Fact } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { CardShadow, Radius, Spacing } from '@/constants/theme';
import { describeAvailability } from '@/features/availability/availability';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor } from '@/types/booking';

/** "Coach Rowan Tide" -> "RT" */
function initials(name: string) {
  return name
    .replace(/^Coach\s+/i, '')
    .split(/\s+/)
    .map((w) => Array.from(w)[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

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

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.background, borderColor: theme.backgroundSelected, borderWidth: 1, boxShadow: CardShadow },
        !instructor?.active && instructor && styles.inactive,
      ]}>
      <View style={styles.top}>
        {instructor?.photoUrl ? (
          <Image source={instructor.photoUrl} style={styles.avatar} contentFit="cover" accessibilityLabel={name} />
        ) : (
          <View style={[styles.avatar, { backgroundColor: theme.tintSoft }]}>
            <ThemedText style={[styles.initials, { color: theme.link }]}>
              {instructor ? initials(name) : '?'}
            </ThemedText>
          </View>
        )}
        <View style={styles.who}>
          <ThemedText style={styles.name} numberOfLines={2}>
            {name.replace(/^Coach\s+/i, '')}
          </ThemedText>
          {instructor && !instructor.active && (
            <ThemedText type="small" themeColor="textSecondary">
              Not taking new students
            </ThemedText>
          )}
        </View>
        <ThemedText
          style={[
            styles.badge,
            waiting
              ? { backgroundColor: theme.tint, color: theme.onTint }
              : { backgroundColor: theme.backgroundElement, color: theme.textSecondary },
          ]}>
          {waiting ? `${waiting} waiting` : 'No requests'}
        </ThemedText>
      </View>

      <View style={styles.profile}>
        {instructor ? (
          <>
            <Fact label="Experience" value={`${instructor.yearsExperience} year${instructor.yearsExperience === 1 ? '' : 's'}`} />
            <Fact label="Ages" value={`${instructor.preferredAges.min} to ${instructor.preferredAges.max}`} />
            <Fact label="Levels" value={instructor.levelsTaught.map((l) => LEVEL_LABEL[l] ?? l).join(', ')} />
            <Fact label="Available" value={instructor.availability?.length ? describeAvailability(instructor.availability).join('\n') : ''} />
          </>
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Families who are happy with any eligible instructor
          </ThemedText>
        )}
      </View>

      {waiting > 0 && <View style={[styles.requests, { borderTopColor: theme.backgroundSelected }]}>{children}</View>}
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
    borderRadius: Radius.card,
    padding: Spacing.four - Spacing.one,
    gap: Spacing.three - Spacing.one,
  },
  inactive: { opacity: 0.75 },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - Spacing.one },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: { fontSize: 17, lineHeight: 22, fontWeight: 600 },
  who: { flex: 1, gap: Spacing.half },
  name: { fontSize: 18, lineHeight: 24, fontWeight: 800, letterSpacing: -0.2 },
  badge: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: 600,
    paddingHorizontal: Spacing.two + Spacing.half,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  profile: { gap: Spacing.half },
  requests: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, gap: Spacing.two },
});
