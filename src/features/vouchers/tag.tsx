import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';

const COLORS = {
  waiting: 'rgba(240, 170, 40, 0.25)',
  done: 'rgba(46, 184, 104, 0.25)',
  problem: 'rgba(255, 107, 125, 0.22)',
} as const;

/** A small colored label, e.g. "Not signed" or "Approved". */
export function Tag({ label, tone }: { label: string; tone: keyof typeof COLORS }) {
  return (
    <ThemedText
      type="smallBold"
      style={{
        alignSelf: 'flex-start',
        backgroundColor: COLORS[tone],
        borderRadius: Radius.pill,
        overflow: 'hidden',
        paddingHorizontal: Spacing.two,
        paddingVertical: Spacing.half,
      }}>
      {label}
    </ThemedText>
  );
}
