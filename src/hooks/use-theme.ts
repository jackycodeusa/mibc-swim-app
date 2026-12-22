import { Colors, StatusColors } from '@/constants/theme';
import { useScheme } from '@/features/settings/appearance';

/** The app's colours, light or dark, following Settings > Appearance. */
export function useTheme() {
  return Colors[useScheme()];
}

/** Lesson status badge colours for the same look. */
export function useStatusColors() {
  return StatusColors[useScheme()];
}
