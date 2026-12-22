import { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { useAnchor } from '@/components/anchor';
import { CloseButton } from '@/components/close-button';
import { FOCUS_RING } from '@/components/focus-ring';
import { Icon } from '@/components/icons';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, FloatingShadow, font, Radius, Spacing } from '@/constants/theme';
import { isoFromUsDate, isRealDate, typeUsDate, usFromIsoDate } from '@/features/instructor/slot-form';
import { useTheme } from '@/hooks/use-theme';

import { addMonths, dateKey, formatLongDate, fromKey, monthGrid, pacificToday, rangeLabel, step } from './dates';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/**
 * A date box: type month/day/year, or tap the calendar and pick the day.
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
  const { ref, measure, style: position } = useAnchor(352);
  const [open, setOpen] = useState(false);
  const real = isRealDate(value);

  function type(text: string) {
    const typed = typeUsDate(text);
    const iso = isoFromUsDate(typed);
    onChange(isRealDate(iso) ? iso : typed);
  }

  return (
    <View style={styles.wrap}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <View ref={ref} {...FOCUS_RING} style={[styles.box, { borderColor: theme.inputBorder, backgroundColor: theme.background }]}>
        <TextInput
          style={[styles.input, { color: theme.text }]}
          value={real ? usFromIsoDate(value) : value}
          onChangeText={type}
          placeholder="MM/DD/YYYY"
          placeholderTextColor={theme.textSecondary}
          keyboardType="number-pad"
          maxLength={10}
          autoCorrect={false}
          accessibilityLabel={`${label}, month/day/year`}
        />
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={`${label}: pick from a calendar`}
          onPress={() => {
            measure();
            setOpen(true);
          }}
          style={({ hovered }) => [styles.open, hovered && { backgroundColor: theme.tintSoft }]}>
          <Icon name="calendar" size={20} color={theme.link} />
        </PressScale>
      </View>
      {real && (
        <ThemedText type="small" themeColor="textSecondary">
          {formatLongDate(value)}
        </ThemedText>
      )}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={[styles.backdrop, { backgroundColor: theme.scrim }]}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close calendar" onPress={() => setOpen(false)} />
          {open && (
            <DaySheet
              label={label}
              value={real ? value : undefined}
              min={min}
              onPick={(d) => {
                onChange(d);
                setOpen(false);
              }}
              onClose={() => setOpen(false)}
              position={position && Number(position.maxHeight) >= MONTH_ROOM ? position : undefined}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

/** A six-week month needs this much height. With less room beside the date box, the calendar opens centred. */
const MONTH_ROOM = 400;

function DaySheet({
  label,
  value,
  min,
  onPick,
  onClose,
  position,
}: {
  label: string;
  value?: string;
  min?: string;
  onPick: (key: string) => void;
  onClose: () => void;
  /** Under the date box on a computer; centred otherwise. */
  position?: ViewStyle;
}) {
  const theme = useTheme();
  const today = pacificToday();
  const [month, setMonth] = useState(() => addMonths(fromKey(value ?? (min && min > today ? min : today)), 0));
  const lastOfPrevious = dateKey(new Date(month.getFullYear(), month.getMonth(), 0));
  const atStart = !!min && lastOfPrevious < min;

  const arrow = (dir: -1 | 1) => {
    const off = dir < 0 && atStart;
    return (
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={dir < 0 ? 'Previous month' : 'Next month'}
        disabled={off}
        onPress={() => setMonth((m) => step(m, 'month', dir))}
        style={({ hovered }) => [styles.arrow, hovered && !off && { backgroundColor: theme.backgroundElement }, off && styles.off]}>
        <ThemedText style={styles.arrowText}>{dir < 0 ? '‹' : '›'}</ThemedText>
      </PressScale>
    );
  };

  return (
    <Animated.View
      entering={FadeInUp.duration(180)}
      role="dialog"
      aria-modal
      aria-label={label}
      style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.backgroundSelected }, position, position && styles.anchored]}>
      <View style={styles.head}>
        <ThemedText type="smallBold" style={styles.headLabel}>
          {label}
        </ThemedText>
        <CloseButton onPress={onClose} />
      </View>
      <View style={styles.head}>
        {arrow(-1)}
        <ThemedText style={styles.month} aria-live="polite">
          {rangeLabel(month, 'month')}
        </ThemedText>
        {arrow(1)}
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <ThemedText key={d} type="small" themeColor="textSecondary" style={styles.weekday}>
            {d}
          </ThemedText>
        ))}
      </View>
      {monthGrid(month).map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((day, i) => {
            if (!day) return <View key={i} style={styles.cell} />;
            const key = dateKey(day);
            const on = key === value;
            const off = !!min && key < min;
            return (
              <PressScale
                key={i}
                accessibilityRole="button"
                accessibilityLabel={formatLongDate(key)}
                accessibilityState={{ selected: on, disabled: off }}
                disabled={off}
                onPress={() => onPick(key)}
                containerStyle={styles.cell}
                style={({ hovered }) => [
                  styles.day,
                  { borderColor: key === today ? theme.tint : 'transparent' },
                  on ? { backgroundColor: theme.tint } : hovered && !off && { backgroundColor: theme.tintSoft },
                ]}>
                <ThemedText style={[styles.dayText, { color: on ? theme.onTint : off ? theme.inputBorder : theme.text }]}>
                  {day.getDate()}
                </ThemedText>
              </PressScale>
            );
          })}
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one },
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.input, overflow: 'hidden' },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: Spacing.three, fontSize: 16, ...font(500) },
  open: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  sheet: {
    width: 352,
    maxWidth: '100%',
    padding: Spacing.three,
    gap: Spacing.half,
    borderRadius: Radius.card,
    borderWidth: BorderWidth,
    boxShadow: FloatingShadow,
  },
  anchored: { width: 352 },
  head: { flexDirection: 'row', alignItems: 'center' },
  headLabel: { flex: 1 },
  month: { flex: 1, textAlign: 'center', fontSize: 17, lineHeight: 24, fontWeight: 600 },
  arrow: { width: 44, height: 44, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 24, lineHeight: 28 },
  off: { opacity: 0.3 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12 },
  cell: { flex: 1 },
  day: { height: 44, borderWidth: 1, borderRadius: Radius.button, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 15, lineHeight: 20, fontWeight: 500, fontVariant: ['tabular-nums'] },
});
