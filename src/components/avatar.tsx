import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { font } from '@/constants/theme';
import { useScheme } from '@/features/settings/appearance';
import { useTheme } from '@/hooks/use-theme';

/**
 * Muted tile colors for people without a photo: a pale fill with a dark text
 * of the same hue (every pair is at least 7:1). Dark mode puts
 * the pale colour on a deep, quiet tile (`dark`). Each person always gets the
 * same one, so a list of names is easy to scan without looking like a rainbow.
 */
const TONES = [
  { fill: '#E4E6F3', ink: '#282B73', dark: '#222555' }, // club navy
  { fill: '#DCE9F5', ink: '#1B4A73', dark: '#1A3855' }, // lake blue
  { fill: '#D8ECE9', ink: '#1A534E', dark: '#1A3D3F' }, // teal
  { fill: '#E0ECDA', ink: '#2C5326', dark: '#243D27' }, // green
  { fill: '#F1E8D6', ink: '#5E4116', dark: '#42321D' }, // sand
  { fill: '#F3E0D8', ink: '#6E3020', dark: '#4C2823' }, // clay
  { fill: '#F1DEE6', ink: '#692543', dark: '#492138' }, // rose
  { fill: '#E7E0F1', ink: '#46306B', dark: '#342850' }, // plum
] as const;

/** Words that aren't part of anyone's initials. */
const SKIP = /^(coach|the|family|mr\.?|mrs\.?|ms\.?|dr\.?)$/i;

/**
 * "Coach Rowan Tide" -> "RT", "Mary Ann Smith" -> "MS", "Morgan family" -> "M",
 * "Pat" -> "P". First and last name only, like a contact card.
 */
export function initialsOf(name?: string) {
  const words = (name ?? '')
    .replace(/\(.*?\)/g, ' ')
    .split(/[\s-]+/)
    .filter((w) => w && !SKIP.test(w) && /\p{L}|\p{N}/u.test(w));
  const first = words[0];
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const letter = (w?: string) => (w ? (Array.from(w).find((c) => /\p{L}|\p{N}/u.test(c)) ?? '') : '');
  return (letter(first) + letter(last)).toLocaleUpperCase();
}

/** The same tone for the same name, everywhere in the app. */
function toneFor(name: string) {
  let hash = 0;
  for (const c of name.trim().toLowerCase()) hash = (hash * 31 + c.codePointAt(0)!) >>> 0;
  return TONES[hash % TONES.length];
}

/** Corner radius for a tile this size: clearly square, softened at the corners. */
export function avatarRadius(size: number) {
  return Math.max(4, Math.round(size * 0.22));
}

/**
 * A person's profile picture: their photo, or a tile with their initials when
 * they haven't added one (or it fails to load). A rounded square, never a circle.
 */
export function Avatar({ photo, size = 32, label, name }: { photo?: string; size?: number; label?: string; name?: string }) {
  const [failed, setFailed] = useState<string>();
  const theme = useTheme();
  const dark = useScheme() === 'dark';
  const edge = dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(20, 22, 28, 0.12)';
  const box = { width: size, height: size, borderRadius: avatarRadius(size) };
  const a11y = { accessibilityLabel: label ?? (name ? `${name}'s picture` : 'Profile picture'), role: 'img' as const };

  if (photo && failed !== photo) {
    return (
      <View style={[styles.frame, box, { backgroundColor: theme.backgroundElement }]} {...a11y}>
        <Image
          source={photo}
          contentFit="cover"
          transition={150}
          onError={() => setFailed(photo)}
          style={StyleSheet.absoluteFill}
          accessible={false}
        />
        {/* A hairline inside the edge, so a pale photo doesn't melt into a white card. */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.edge, { borderRadius: box.borderRadius, borderColor: edge }]} />
      </View>
    );
  }

  const letters = initialsOf(name);
  const pair = toneFor(name ?? '');
  const tone = dark ? { fill: pair.dark, ink: pair.fill } : pair;
  return (
    <View style={[styles.tile, box, { backgroundColor: tone.fill }]} {...a11y}>
      {letters ? (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[
            styles.initials,
            font(600),
            {
              color: tone.ink,
              fontSize: Math.round(size * (letters.length > 1 ? 0.38 : 0.44)),
              lineHeight: size,
              letterSpacing: size >= 40 ? 0.2 : 0,
            },
          ]}>
          {letters}
        </Text>
      ) : (
        <Silhouette size={size} color={tone.ink} />
      )}
    </View>
  );
}

/** Head and shoulders, for someone with no name or photo yet. */
function Silhouette({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" style={styles.silhouette}>
      <Path d="M20 21.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z" fill={color} opacity={0.55} />
      <Path d="M6.5 40c.9-7.6 6.4-12.5 13.5-12.5S32.6 32.4 33.5 40Z" fill={color} opacity={0.55} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden' },
  edge: { borderWidth: StyleSheet.hairlineWidth },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(20, 22, 28, 0.06)',
  },
  initials: { textAlign: 'center', includeFontPadding: false, textAlignVertical: 'center' },
  silhouette: { position: 'absolute', bottom: 0 },
});
