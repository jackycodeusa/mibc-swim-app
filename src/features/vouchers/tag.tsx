import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, StatusColors } from '@/constants/theme';

/** Each tone is a StatusColors text-on-fill pair, so every tag reads at 4.5:1 or better. */
const COLORS = {
  waiting: StatusColors.pending,
  done: StatusColors.confirmed,
  problem: StatusColors.denied,
  neutral: StatusColors.neutral,
  info: StatusColors.open,
} as const;

/** A small colored label, e.g. "Not signed" or "Approved". */
export function Tag({ label, tone }: { label: string; tone: keyof typeof COLORS }) {
  const c = COLORS[tone];
  return (
    <ThemedText
      type="smallBold"
      style={{
        alignSelf: 'flex-start',
        backgroundColor: c.fill,
        color: c.text,
        borderRadius: Radius.pill,
        overflow: 'hidden',
        paddingHorizontal: Spacing.two,
        paddingVertical: Spacing.half,
      }}>
      {label}
    </ThemedText>
  );
}
