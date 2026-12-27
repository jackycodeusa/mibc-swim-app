import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useScheme } from '@/features/settings/appearance';
import { useTheme } from '@/hooks/use-theme';
import { Spacing } from '@/constants/theme';

/** The logo from mibeachclub.com: 558 × 122 px, one navy colour on transparent. */
const LOGO = require('@/assets/images/brand/club-logo.png');
const LOGO_WHITE = require('@/assets/images/brand/club-logo-white.png');
const RATIO = 558 / 122;

/**
 * The Mercer Island Beach Club logo, as the club shows it on its website.
 * `height` sets the size; the width follows. `onDark` gives the white version
 * for navy backgrounds (dark mode always uses it). `label` adds a small spaced caption under it, such as
 * "SWIM LESSONS", lined up with the logo's text.
 */
export function ClubLogo({
  height = 40,
  onDark = false,
  label,
  align = 'center',
  swirl = false,
}: {
  height?: number;
  onDark?: boolean;
  label?: string;
  align?: 'center' | 'flex-start';
  /** Only the swirl, for a phone's top bar, where the full logo would leave no room for the page title. */
  swirl?: boolean;
}) {
  const theme = useTheme();
  const white = useScheme() === 'dark' || onDark;
  return (
    <View style={[styles.wrap, { alignItems: align }]} accessibilityRole="image" accessibilityLabel={`Mercer Island Beach Club${label ? ` ${label}` : ''}`}>
      <Image
        source={white ? LOGO_WHITE : LOGO}
        style={{ height, width: swirl ? height : Math.round(height * RATIO) }}
        // The swirl is the square at the left end of the logo.
        contentFit={swirl ? 'cover' : 'contain'}
        contentPosition={swirl ? 'left' : 'center'}
        accessible={false}
      />
      {label && (
        <View style={[styles.rule, { width: Math.round(height * RATIO), borderTopColor: white ? '#FFFFFF' : theme.tint }]}>
          <ThemedText
            style={[
              styles.label,
              { color: white ? '#FFFFFF' : theme.tint, fontSize: Math.max(10, Math.min(12, Math.round(height * 0.28))) },
            ]}>
            {label.toUpperCase()}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  rule: { borderTopWidth: 1, paddingTop: Spacing.two, alignItems: 'center' },
  label: { fontWeight: 600, letterSpacing: 2, lineHeight: 16 },
});
