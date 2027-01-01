import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, ZoomIn } from 'react-native-reanimated';

import { Button, ButtonRow } from '@/components/basics';
import { GlassLayer } from '@/components/glass';
import { Icon } from '@/components/icons';
import { EASE } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Motion, Radius, Spacing, Type } from '@/constants/theme';
import { formatLongDate, formatTimeRange } from '@/features/calendar/dates';
import { dollars, LESSON_TYPE_LABEL, lessonPrice } from '@/features/payments/price';
import { lessonsAhead, nextStart } from '@/features/scheduling/series';
import { useAction } from '@/hooks/use-action';
import { useShadows, useTheme } from '@/hooks/use-theme';
import type { Instructor, Slot } from '@/types/booking';

const MARK_IN = ZoomIn.duration(Motion.expand).easing(EASE).reduceMotion(ReduceMotion.System);

/** One line of what's being booked. Left out when there's no value. */
export interface BookingFact {
  label: string;
  value?: string;
}

export interface BookingSuccess {
  title: string;
  text: string;
  /** Only some of it went through: shown as a warning, without the check mark. */
  partial?: boolean;
}

export interface BookingQuestion {
  title: string;
  facts: BookingFact[];
  /** What confirming does, or what happens next. */
  text: string;
  /** The button that books it, and its label while that runs. */
  confirm: string;
  busy: string;
  /** Does the booking. Returns the success message, or nothing to just close the pop-up. A thrown error shows in the pop-up. */
  book: () => Promise<BookingSuccess | undefined>;
  /** Runs once the family closes the success message. */
  after?: () => void;
}

/**
 * The pop-up every booking goes through: check the details and confirm, then a
 * success message in the same pop-up. Call `ask` from the button, and render
 * `popup` somewhere that stays on screen after the booking goes through. Inside
 * another pop-up, render it inside that one: iPhone can't open it from outside.
 */
export function useBookingPopup() {
  const [question, setQuestion] = useState<BookingQuestion>();
  const [success, setSuccess] = useState<BookingSuccess>();
  // Apart from the question, so the words stay put while the pop-up fades out.
  const [open, setOpen] = useState(false);
  const sending = useRef(false);
  const { busy, error, run, setError } = useAction();

  function ask(next: BookingQuestion) {
    setError(undefined);
    setSuccess(undefined);
    setQuestion(next);
    setOpen(true);
  }

  function close() {
    if (sending.current) return;
    setOpen(false);
    if (success) question?.after?.();
  }

  async function confirm() {
    if (!question || sending.current) return; // a double tap books once
    sending.current = true;
    await run('book', async () => {
      const done = await question.book();
      if (done) setSuccess(done);
      else setOpen(false);
    });
    sending.current = false;
  }

  const popup = question && (
    <BookingDialog
      open={open}
      question={question}
      success={success}
      busy={!!busy}
      error={error}
      onConfirm={() => void confirm()}
      onClose={close}
    />
  );
  return { ask, popup };
}

/** The pop-up itself. With `success` it shows that message in place of the question. */
export function BookingDialog({
  open,
  question,
  success,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  question: Pick<BookingQuestion, 'title' | 'facts' | 'text' | 'confirm' | 'busy'>;
  success?: BookingSuccess;
  busy?: boolean;
  error?: string;
  onConfirm?: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const shadows = useShadows();
  const title = success?.title ?? question.title;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} aria-label={title}>
      <View style={[styles.backdrop, { backgroundColor: theme.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} aria-hidden focusable={false} onPress={onClose} />
        {/* No entering animation here: on the web it pins the box to its first height, and the success message is taller. */}
        <View
          style={[styles.box, { borderColor: theme.glassBorder, boxShadow: shadows.floating }]}>
          <GlassLayer />
          <ScrollView contentContainerStyle={styles.content}>
            {success && (
              <Animated.View
                entering={MARK_IN}
                style={[styles.mark, { backgroundColor: success.partial ? theme.dangerFill : theme.tint }]}>
                <Icon name={success.partial ? 'alert' : 'check'} size={32} color={theme.onTint} strokeWidth={2.5} />
              </Animated.View>
            )}
            <View aria-live="polite" style={styles.words}>
              <ThemedText role="heading" aria-level={2} style={[Type.h2, success && styles.centered]}>
                {title}
              </ThemedText>
              {success && <ThemedText style={styles.centered}>{success.text}</ThemedText>}
            </View>
            <View>
              {question.facts.map(
                ({ label, value }) =>
                  value && (
                    <View key={label} style={[styles.fact, { borderTopColor: theme.backgroundSelected }]}>
                      <ThemedText type="small" themeColor="textSecondary" style={styles.factLabel}>
                        {label}
                      </ThemedText>
                      <ThemedText type="small" style={styles.factValue}>
                        {value}
                      </ThemedText>
                    </View>
                  ),
              )}
            </View>
            {!success && (
              <ThemedText type="small" themeColor="textSecondary">
                {question.text}
              </ThemedText>
            )}
            {error && (
              <ThemedText role="alert" aria-live="assertive" type="small" style={{ color: theme.danger }}>
                {error}
              </ThemedText>
            )}
            {success ? (
              <Button title="Done" onPress={onClose} />
            ) : (
              <ButtonRow>
                <Button title={busy ? question.busy : question.confirm} disabled={busy} onPress={() => onConfirm?.()} />
                <Button title="Go back" variant="secondary" disabled={busy} onPress={onClose} />
              </ButtonRow>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** The lines for a lesson at a set time. */
export function lessonFacts(slot: Slot, instructor: Instructor | undefined, swimmers: string, start = nextStart(slot)): BookingFact[] {
  const weekly = slot.bookingType === 'recurring';
  const weeks = lessonsAhead(slot).length;
  return [
    { label: 'Swimmer', value: swimmers },
    { label: 'Instructor', value: instructor?.name },
    { label: weekly ? 'Next lesson' : 'Date', value: formatLongDate(start) },
    { label: 'Time', value: formatTimeRange(start, slot.lengthMinutes) },
    { label: 'Repeats', value: weekly ? `Every week, ${weeks} lesson${weeks === 1 ? '' : 's'}` : undefined },
    { label: 'Lesson', value: `${LESSON_TYPE_LABEL[slot.lessonType ?? 'private']}, ${slot.lengthMinutes} minutes` },
    {
      label: 'Price',
      value: `${dollars(lessonPrice(instructor, slot.lessonType, slot.lengthMinutes).cents)} per person${weekly ? ', per lesson' : ''}`,
    },
  ];
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.three },
  box: { width: '100%', maxWidth: 440, maxHeight: '90%', overflow: 'hidden', borderWidth: BorderWidth, borderRadius: Radius.sheet },
  content: { padding: Spacing.four, gap: Spacing.three },
  mark: { width: 64, height: 64, borderRadius: 32, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  words: { gap: Spacing.two },
  centered: { textAlign: 'center' },
  fact: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.two, borderTopWidth: BorderWidth },
  factLabel: { width: 96, flexShrink: 0 },
  factValue: { flex: 1, minWidth: 0 },
});
