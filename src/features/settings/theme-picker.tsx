import { StyleSheet, View } from 'react-native';

import { RadioDot } from '@/components/controls';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Colors, Radius, Spacing, type ColorScheme } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { setAppearance, useAppearance, type AppearanceSetting } from './appearance';

const LOOKS: { value: AppearanceSetting; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Auto' },
];

/** Light, dark or matching the device, each shown as a small drawing of the app in those colours. */
export function ThemePicker() {
  const theme = useTheme();
  const chosen = useAppearance();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Appearance" style={styles.looks}>
      {LOOKS.map((look) => {
        const on = look.value === chosen;
        return (
          <PressScale
            key={look.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            accessibilityLabel={look.label}
            onPress={() => setAppearance(look.value)}
            containerStyle={styles.look}
            style={styles.lookInner}>
            {({ hovered }: { hovered?: boolean }) => (
              <>
                <View style={[styles.frame, { borderColor: on ? theme.link : hovered ? theme.textSecondary : theme.controlBorder }, on && styles.frameOn]}>
                  {look.value === 'system' ? (
                    <>
                      <Miniature scheme="light" half />
                      <Miniature scheme="dark" half />
                    </>
                  ) : (
                    <Miniature scheme={look.value} />
                  )}
                </View>
                <View style={styles.name}>
                  <RadioDot on={on} />
                  <ThemedText type="small">{look.label}</ThemedText>
                </View>
              </>
            )}
          </PressScale>
        );
      })}
    </View>
  );
}

/** The app in miniature: the sidebar, a headline, a button and two boxes. */
function Miniature({ scheme, half }: { scheme: ColorScheme; half?: boolean }) {
  const c = Colors[scheme];
  const line = { backgroundColor: c.controlBorder };
  return (
    <View style={[styles.mini, { backgroundColor: c.page }]}>
      {!half && (
        <View style={[styles.miniSide, { borderColor: c.controlBorder }]}>
          <View style={[styles.miniLine, { backgroundColor: c.tint }]} />
          <View style={[styles.miniLine, line]} />
          <View style={[styles.miniLine, line]} />
        </View>
      )}
      <View style={styles.miniMain}>
        <View style={[styles.miniHead, { backgroundColor: c.text }]} />
        <View style={[styles.miniButton, { backgroundColor: c.tint }]} />
        <View style={styles.miniBoxes}>
          <View style={[styles.miniBox, { borderColor: c.controlBorder }]} />
          {!half && <View style={[styles.miniBox, { borderColor: c.controlBorder }]} />}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  looks: { flexDirection: 'row', gap: Spacing.three },
  look: { flex: 1, maxWidth: 184 },
  lookInner: { gap: Spacing.two },
  frame: { height: 104, flexDirection: 'row', borderWidth: BorderWidth, borderRadius: Radius.small + Spacing.one, overflow: 'hidden' },
  frameOn: { borderWidth: 2 },
  name: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  mini: { flex: 1, flexDirection: 'row', padding: Spacing.two, gap: Spacing.two, overflow: 'hidden' },
  miniSide: { width: 24, borderWidth: BorderWidth, borderRadius: Spacing.one, padding: Spacing.one, gap: Spacing.one },
  miniLine: { height: 4, borderRadius: 2 },
  miniMain: { flex: 1, gap: Spacing.two, paddingTop: Spacing.one },
  miniHead: { width: '72%', height: 8, borderRadius: 4 },
  miniButton: { width: 24, height: 8, borderRadius: 2 },
  miniBoxes: { flex: 1, flexDirection: 'row', gap: Spacing.one },
  miniBox: { flex: 1, borderWidth: BorderWidth, borderRadius: Spacing.one },
});
