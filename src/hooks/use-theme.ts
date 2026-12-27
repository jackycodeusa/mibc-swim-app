import { Colors, Shadows, StatusColors } from '@/constants/theme';
import { useScheme } from '@/features/settings/appearance';

/** The app's colours, light or dark, following Settings > Appearance. */
export function useTheme() {
  return Colors[useScheme()];
}

/** Lesson status badge colours for the same look. */
export function useStatusColors() {
  return StatusColors[useScheme()];
}

/** How far a surface stands off the page: a box, a lifted box, or a floating menu. */
export function useShadows() {
  return Shadows[useScheme()];
}
