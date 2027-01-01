import { useState } from 'react';
import { View } from 'react-native';

import { Button, formatWhen, Section } from '@/components/basics';
import { Box, BoxGrid } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { answerOffer, getInstructors, getOffers, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { lessonFacts, useBookingPopup, type BookingQuestion } from '@/features/booking/booking-popup';
import { repeatText } from '@/features/calendar/events';
import { dollars, lessonPrice } from '@/features/payments/price';
import { lessonsAhead, nextStart, occurrences, shortDay } from '@/features/scheduling/series';
import { useTheme } from '@/hooks/use-theme';
import type { Instructor, Offer, Slot, Swimmer } from '@/types/booking';

/**
 * Times a manager offered this family: a regular weekly time matched to a
 * waitlist swimmer, or back-to-back times with the swimmer's own instructor.
 * Accept one (it's approved already, so next is Book it) or decline.
 * Hidden when there's nothing to answer.
 */
export function OffersForYou({ familyId }: { familyId: string }) {
  const { data: offers } = useData(() => getOffers({ familyId }), [familyId]);
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const offered = (offers ?? []).flatMap((o) => (o.status === 'open' ? [...o.slotIds, ...o.fallbackSlotIds] : [])).join();
  const { data: slots } = useData(() => getSlots({ ids: offered ? offered.split(',') : [] }), [offered]);
  const { data: instructors } = useData(() => getInstructors());
  const { ask, popup } = useBookingPopup();

  const waiting = (offers ?? []).flatMap((o) =>
    o.status !== 'open'
      ? []
      : (swimmers ?? [])
          .filter((s) => o.swimmerIds.includes(s.id) && !o.replies.some((x) => x.swimmerId === s.id))
          .map((swimmer) => ({ offer: o, swimmer })),
  );
  // Taking the last offer empties this list, and its success message still has to show.
  if (waiting.length === 0) return popup;

  return (
    <Section title={`Offers for you (${waiting.length})`} hint="The club picked these times for you. Take one, or say no thanks.">
      <BoxGrid min={300} hug>
        {waiting.map(({ offer, swimmer }) => (
          <OfferCard
            key={`${offer.id}:${swimmer.id}`}
            offer={offer}
            swimmer={swimmer}
            ask={ask}
            slots={slots ?? []}
            instructor={instructors?.find((i) => i.id === offer.instructorId)}
          />
        ))}
      </BoxGrid>
      {popup}
    </Section>
  );
}

function OfferCard({
  offer,
  swimmer,
  slots,
  instructor,
  ask,
}: {
  offer: Offer;
  swimmer: Swimmer;
  slots: Slot[];
  instructor?: Instructor;
  ask: (question: BookingQuestion) => void;
}) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const ids = [...offer.slotIds, ...(offer.fallbackReleasedAt ? offer.fallbackSlotIds : [])];
  const times = ids
    .map((id) => slots.find((s) => s.id === id))
    .filter((s): s is Slot => !!s)
    .sort((a, b) => a.start.localeCompare(b.start));

  function take(slot: Slot) {
    ask({
      title: 'Take this time?',
      facts: lessonFacts(slot, instructor, swimmer.name),
      text: 'The club already approved it. Next, you finish booking it under My requests.',
      confirm: 'Confirm this time',
      busy: 'Saving…',
      book: async () => {
        await answerOffer(offer.id, swimmer.id, slot.id);
        return { title: 'The time is yours!', text: 'One step left: open My requests and tap Book it to finish.' };
      },
    });
  }

  async function decline() {
    setError(undefined);
    setBusy(true);
    try {
      await answerOffer(offer.id, swimmer.id, null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box>
      <ThemedText type="smallBold">
        {offer.kind === 'recurring-match' ? 'A regular weekly time' : 'Back-to-back times'} for {swimmer.name} with{' '}
        {instructor?.name ?? 'an instructor'}
      </ThemedText>
      {offer.note && (
        <ThemedText type="small" themeColor="textSecondary">
          “{offer.note}”
        </ThemedText>
      )}
      {offer.fallbackReleasedAt && offer.fallbackSlotIds.length > 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          More times were just added to this offer.
        </ThemedText>
      )}
      <View style={{ gap: Spacing.two }}>
        {times.map((slot) => {
          const taken = slot.status !== 'open';
          const ahead = lessonsAhead(slot);
          const weeks = ahead.length ? ahead : occurrences(slot);
          return (
            <View key={slot.id} style={{ gap: Spacing.one }}>
              <ThemedText type="small">
                {formatWhen(nextStart(slot))}, {slot.lengthMinutes} min,{' '}
                {dollars(lessonPrice(instructor, slot.lessonType, slot.lengthMinutes).cents)} per person
                {slot.bookingType === 'recurring' ? `, ${repeatText(slot)}` : ''}
              </ThemedText>
              {slot.bookingType === 'recurring' && (
                <ThemedText type="small" themeColor="textSecondary">
                  Dates: {weeks.map((w) => shortDay(w.start)).join(', ')}
                </ThemedText>
              )}
              <Button
                title={taken ? 'Taken by another family' : 'Take this time'}
                disabled={busy || taken}
                onPress={() => take(slot)}
              />
            </View>
          );
        })}
      </View>
      <Button title={busy ? 'Saving…' : 'No thanks'} variant="secondary" disabled={busy} onPress={decline} />
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </Box>
  );
}
