import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { describeAvailability } from '@/features/availability/availability';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor } from '@/types/booking';

/** "Coach Rowan Tide" -> "RT" */
function initials(name: string) {
  return name
    .replace(/^Coach\s+/i, '')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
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
  const profile = instructor
    ? [
        `${instructor.yearsExperience} yr${instructor.yearsExperience === 1 ? '' : 's'} experience · Ages ${instructor.preferredAges.min}–${instructor.preferredAges.max}`,
        instructor.levelsTaught.map((l) => LEVEL_LABEL[l] ?? l).join(', '),
        ...(instructor.availability?.length ? [`Available ${describeAvailability(instructor.availability).join(', ')}`] : []),
      ]
    : ['Families who are happy with any eligible instructor'];

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.background },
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
        {profile.map((line) => (
          <ThemedText key={line} type="small" themeColor="textSecondary">
            {line}
          </ThemedText>
        ))}
      </View>

      {waiting > 0 && <View style={[styles.requests, { borderTopColor: theme.backgroundSelected }]}>{children}</View>}
    </View>
  );
}

/** Instructor cards side by side on a computer, stacked on a phone. */
export function CardGrid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, alignItems: 'flex-start' },
  card: {
    flexGrow: 1,
    flexBasis: 320,
    maxWidth: 560,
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
  name: { fontSize: 18, lineHeight: 24, fontWeight: 600, letterSpacing: -0.2 },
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
