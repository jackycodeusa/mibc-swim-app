import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';

import { FOCUS_RING } from '@/components/focus-ring';
import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { useReveal } from '@/components/reveal';
import { ThemedText } from '@/components/themed-text';
import { font, Radius, Scale, Spacing } from '@/constants/theme';
import { isoFromUsDate, isRealDate, typeUsDate, usFromIsoDate } from '@/features/instructor/slot-form';
import { useControlHeight } from '@/hooks/use-dense';
import { useTheme } from '@/hooks/use-theme';

import { formatLongDate } from './dates';
import { MiniCalendar } from './mini-calendar';

/**
 * A date box: tap it and a small calendar opens right under it. Pick the day
 * there, or keep typing month/day/year; both work at the same time.
 *
 * `value` is "2027-01-16" once the date is complete, or whatever has been
 * typed so far ("01/1"), so a form's own check can say what is missing.
 */
export function DateField({
  label,
  value,
  onChange,
  min,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  /** The first day that can be picked in the calendar, "2027-01-16". */
  min?: string;
}) {
  const theme = useTheme();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const field = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  useReveal(field, open);
  /** Set while focus goes back to the box after a pick, so that doesn't open the calendar again. */
  const returning = useRef(false);
  const computer = useWindowDimensions().width >= 600 && Platform.OS === 'web';
  const real = isRealDate(value);
  const height = useControlHeight();

  function type(text: string) {
    const typed = typeUsDate(text);
    const iso = isoFromUsDate(typed);
    const done = isRealDate(iso);
    onChange(done ? iso : typed);
    // A finished date needs no calendar. One that is too early keeps it open, to show which days are left.
    const finished = done && !(min && iso < min);
    setOpen(!finished);
    // The number pad has no Done key, so put it away too.
    if (finished && !computer) input.current?.blur();
  }

  function close() {
    setOpen(false);
    if (computer) {
      // The pressed day is gone, so keep a keyboard user's place in the form.
      returning.current = true;
      input.current?.focus();
      returning.current = false;
    } else {
      input.current?.blur();
      Keyboard.dismiss();
    }
  }

  return (
    <View ref={field} style={styles.wrap}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View {...FOCUS_RING} style={[styles.box, { borderColor: theme.inputBorder, backgroundColor: theme.background }]}>
        <TextInput
          ref={input}
          style={[styles.input, { color: theme.text, minHeight: height - 2 }, height < 44 && styles.dense]}
          value={real ? usFromIsoDate(value) : value}
          onChangeText={type}
          onFocus={() => {
            if (!returning.current) setOpen(true);
          }}
          // Web: a click on the box when it already has focus opens the calendar again.
          {...(Platform.OS === 'web' ? ({ onClick: () => setOpen(true) } as object) : undefined)}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === 'Escape') setOpen(false);
          }}
          placeholder="MM/DD/YYYY"
          placeholderTextColor={theme.textSecondary}
          keyboardType="number-pad"
          maxLength={10}
          autoCorrect={false}
          accessibilityLabel={`${label}, month/day/year`}
        />
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${open ? 'close the' : 'pick from a'} calendar`}
          aria-expanded={open}
          onPress={() => {
            // Picking instead of typing: put the phone's keyboard away.
            Keyboard.dismiss();
            setOpen(!open);
          }}
          style={({ hovered }) => [styles.open, { height: height - 2 }, hovered && { backgroundColor: theme.tintSoft }]}>
          <Icon name="calendar" size={18} color={theme.textSecondary} />
        </PressScale>
      </View>
      {real && (
        <ThemedText type="small" themeColor="textSecondary">
          {formatLongDate(value)}
        </ThemedText>
      )}
      {open && (
        <MiniCalendar
          label={label}
          value={real ? value : undefined}
          min={min}
          onPick={(d) => {
            onChange(d);
            close();
          }}
          onClose={close}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.input, overflow: 'hidden' },
  input: { flex: 1, minWidth: 0, paddingHorizontal: Spacing.three, ...Scale.body, ...font(400) },
  dense: { ...Scale.small },
  open: { width: 48, alignItems: 'center', justifyContent: 'center' },
});
