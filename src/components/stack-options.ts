import { Colors, font } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** Header and background styling shared by every stack, so all views match. */
export function useStackOptions() {
  const c = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return {
    headerShadowVisible: false,
    headerStyle: { backgroundColor: c.background },
    headerTitleStyle: { ...font(700), fontSize: 17, color: c.text },
    headerTintColor: c.tint,
    contentStyle: { backgroundColor: c.page },
  } as const;
}
