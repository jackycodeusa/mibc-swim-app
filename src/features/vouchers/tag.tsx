import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Type, type StatusKey } from '@/constants/theme';
import { useStatusColors } from '@/hooks/use-theme';

/** Each tone is a status colour's text-on-fill pair, so every tag reads at 4.5:1 or better. */
const TONES = {
  waiting: 'pending',
  // Finished things stay quiet; what still waits on someone stands out more.
  done: 'open',
  problem: 'denied',
  neutral: 'neutral',
  info: 'open',
} as const satisfies Record<string, StatusKey>;

/** A small colored label, e.g. "Not signed" or "Approved". */
export function Tag({ label, tone }: { label: string; tone: keyof typeof TONES }) {
  const c = useStatusColors()[TONES[tone]];
  return (
    <ThemedText
      style={{
        ...Type.badge,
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
