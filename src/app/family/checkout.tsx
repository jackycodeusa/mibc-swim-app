import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, PageHeader, Screen, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Type } from '@/constants/theme';
import { cancelCheckout, chargeToMemberAccount, getFamily, getInstructors, getRequests, getSettings, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { BookingDialog, useBookingPopup } from '@/features/booking/booking-popup';
import { LegalFooter } from '@/features/legal/legal-page';
import { LoadError } from '@/features/records/load-error';
import { formatLongDate, formatTimeRange } from '@/features/calendar/dates';
import { openCheckout, type CheckoutOutcome } from '@/features/payments/open-checkout';
import { dollars, LESSON_TYPE_LABEL, lessonPrice } from '@/features/payments/price';
import { lessonsAhead } from '@/features/scheduling/series';
import { useTheme } from '@/hooks/use-theme';
import { goBack } from '@/features/navigation/go';

const BOOKED = { title: 'You’re booked!', text: 'The lesson is on your calendar. See you at the pool.' };

/**
 * Book an approved lesson. The usual way is "Charge to my member account":
 * the lesson goes on the family's club member account and shows up on the
 * monthly club statement with their other club charges, so there's no
 * separate payment. Paying by card (Stripe) stays as a second option.
 */
export default function Checkout() {
  const theme = useTheme();
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const familyId = useSession()?.accountId ?? '';
  const { data: requests, error: loadError } = useData(() => getRequests({ familyId }), [familyId]);
  const request = requests?.find((r) => r.id === requestId);
  const slotId = request?.slotId;
  const { data: slots } = useData(() => (requests ? getSlots({ ids: slotId ? [slotId] : [] }) : Promise.resolve(undefined)), [!requests, slotId]);
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: settings } = useData(() => getSettings());
  const { data: family } = useData(() => getFamily(familyId), [familyId]);
  const [busy, setBusy] = useState<'card' | 'cancel'>();
  const [outcome, setOutcome] = useState<CheckoutOutcome>();
  const [error, setError] = useState<string>();
  const { ask, popup } = useBookingPopup();
  const [seen, setSeen] = useState(false);

  const slot = slots?.find((s) => s.id === request?.slotId);
  const swimmer = swimmers?.find((s) => s.id === request?.swimmerId);
  const instructor = instructors?.find((i) => i.id === (request?.instructorId ?? slot?.instructorId));
  const mode = settings?.paymentsMode ?? 'sample';
  const price = request ? lessonPrice(instructor, request.lessonType, request.lengthMinutes) : undefined;
  const booked = request?.status === 'confirmed';
  // A weekly series costs the per-lesson price for every lesson date still
  // ahead (passed and skipped weeks don't count), the same count the member
  // charges and Stripe use. Once booked, count the dates that were ahead when
  // it was paid for.
  const since = booked && request?.paidAt ? new Date(request.paidAt) : new Date();
  const dates = slot ? lessonsAhead(slot, since) : [];
  const lessons = request?.bookingType === 'recurring' && slot ? dates.length : 1;
  const firstDate = dates[0]?.start ?? slot?.start;
  // Once booked: a member-account booking stores the per-lesson price (one
  // charge per date); a card payment stores what Stripe charged in all.
  const paidTotal = booked && request?.paymentMethod !== 'member-account' ? request?.amountCents : undefined;
  const storedUnit = booked && request?.paymentMethod === 'member-account' ? request.amountCents : undefined;
  const unitCents = paidTotal !== undefined ? Math.round(paidTotal / Math.max(lessons, 1)) : (storedUnit ?? price?.cents);
  const totalCents = paidTotal ?? (unitCents !== undefined ? unitCents * lessons : undefined);

  if (!request) {
    return (
      <Screen>
        {!requests && loadError ? (
          <LoadError what="This request" error={loadError} />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            {requests ? 'This request was not found.' : 'Loading…'}
          </ThemedText>
        )}
        {requests && <Button title="Back" variant="secondary" onPress={() => goBack('/family?section=requests')} />}
      </Screen>
    );
  }

  async function pay() {
    setError(undefined);
    setBusy('card');
    try {
      const result = await openCheckout(request!.id, mode);
      // Phone: the family closed Stripe's sheet without paying. Close the page
      // on Stripe too, so the member account option works straight away.
      if (result === 'cancelled') await cancelCheckout(request!.id).catch(() => undefined);
      setOutcome(result);
      return result;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  /** Close the open card page so the family can choose another way to pay. */
  async function cancelCard() {
    setError(undefined);
    setBusy('cancel');
    try {
      await cancelCheckout(request!.id);
      setOutcome('cancelled');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  const facts = [
    { label: 'Swimmer', value: swimmer?.name },
    { label: 'Instructor', value: instructor?.name },
    { label: 'Date', value: firstDate && formatLongDate(firstDate) },
    { label: 'Time', value: slot && firstDate && formatTimeRange(firstDate, slot.lengthMinutes) },
    { label: 'Repeats', value: request.bookingType === 'recurring' ? `Weekly, ${lessons} lessons` : undefined },
    { label: 'Total', value: totalCents !== undefined ? dollars(totalCents) : undefined },
  ];

  function askMember() {
    setError(undefined);
    ask({
      title: 'Book this lesson?',
      facts,
      text: `This goes on member account ${family?.memberId ?? ''}. Nothing to pay now.`,
      confirm: 'Confirm booking',
      busy: 'Booking…',
      book: async () => {
        await chargeToMemberAccount(request!.id);
        setOutcome('booked');
        return BOOKED;
      },
    });
  }

  function askCard() {
    setError(undefined);
    ask({
      title: 'Book and pay by card?',
      facts,
      text: mode === 'sample' ? 'Sample checkout: no money moves while the club is testing.' : 'Next, you pay on Stripe’s secure page.',
      confirm: mode === 'sample' ? 'Confirm booking' : 'Confirm and pay',
      busy: 'Opening secure checkout…',
      book: async () => {
        // On Stripe's page, the success message waits until the payment is confirmed (below).
        return (await pay()) === 'booked' ? BOOKED : undefined;
      },
    });
  }

  const memberBilling = settings?.memberBilling !== false;
  // Store builds never offer the practice card checkout: until real payments
  // are on, a member would only get an error from it, and Apple rejects test
  // features. Charging to the member account still works.
  const cardReady = mode === 'stripe-live' || Platform.OS === 'web' || __DEV__;
  const paidHow =
    request.paymentMethod === 'member-account'
      ? `Charged to member account ${family?.memberId ?? ''}. It will be on your next club statement.`
      : request.paymentMethod === 'card'
        ? mode === 'sample'
          ? 'Paid by card (sample checkout: no money moved).'
          : 'Paid by card.'
        : request.paymentMethod === 'desk'
          ? 'Paid at the front desk.'
          : request.paymentMethod === 'sample'
            ? 'Paid by card (sample checkout: no money moved).'
            : undefined;

  const waiting = !booked && (outcome === 'paid' || outcome === 'opened');

  return (
    <Screen>
      {popup}
      {/* Stripe just confirmed a card payment made from this page. */}
      <BookingDialog
        open={booked && (outcome === 'paid' || outcome === 'opened') && !seen}
        question={{ title: '', facts, text: '', confirm: '', busy: '' }}
        success={BOOKED}
        onClose={() => setSeen(true)}
      />
      <PageHeader
        title={booked ? 'You’re booked' : 'Book this lesson'}
        subtitle={
          booked
            ? 'The lesson is on your calendar. See you at the pool.'
            : 'Check the details, then add it to your club member account to book it.'
        }
      />

      <Card>
        <Line label="Swimmer" value={swimmer?.name} />
        <Line label="Instructor" value={instructor?.name} />
        {slot && firstDate && <Line label="Date" value={formatLongDate(firstDate)} />}
        {slot && firstDate && <Line label="Time" value={formatTimeRange(firstDate, slot.lengthMinutes)} />}
        <Line label="Lesson" value={`${LESSON_TYPE_LABEL[request.lessonType ?? 'private']}, ${request.lengthMinutes} minutes`} />
        <Line
          label="Repeats"
          value={request.bookingType === 'recurring' && slot ? `Weekly, ${lessons} lessons` : 'One-time lesson'}
        />
        {price && totalCents !== undefined && (
          <View style={styles.total}>
            <ThemedText type="smallBold">Total</ThemedText>
            <View style={styles.totalRight}>
              <ThemedText style={styles.amount}>{dollars(totalCents)}</ThemedText>
              {lessons > 1 && unitCents !== undefined && (
                <ThemedText type="small" themeColor="textSecondary">
                  ({dollars(unitCents)} × {lessons} lessons)
                </ThemedText>
              )}
            </View>
          </View>
        )}
        {price && (
          <ThemedText type="small" themeColor="textSecondary">
            Price per person{request.bookingType === 'recurring' ? ', per lesson' : ''}, from the club’s{' '}
            {instructor?.tier === 'director' || instructor?.tier === 'coordinator'
              ? 'Aquatics Director & Coordinator'
              : 'Junior Instructor'}{' '}
            rates.
          </ThemedText>
        )}
        <StatusPill status={request.status} />
      </Card>

      {booked ? (
        <>
          {paidHow && (
            <ThemedText type="small" themeColor="textSecondary">
              {paidHow}
            </ThemedText>
          )}
          <Button title="Back to my lessons" onPress={() => goBack('/family?section=requests')} />
        </>
      ) : request.status !== 'approved' ? (
        <ThemedText type="small">Payment opens after a manager approves this request.</ThemedText>
      ) : !request.slotId ? (
        <ThemedText type="small">
          This lesson doesn’t have a set time yet, so it can’t be booked. You can book it once an instructor and time
          are picked.
        </ThemedText>
      ) : waiting ? (
        <Card>
          <ThemedText type="smallBold">Waiting for Stripe to confirm…</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {outcome === 'opened'
              ? 'Finish paying in the Stripe window. This page updates by itself when the payment goes through.'
              : 'Payment received. Your lesson will show as booked in a few seconds.'}
          </ThemedText>
          {outcome === 'opened' && (
            <>
              <Button title="Open the payment window again" variant="secondary" disabled={!!busy} onPress={pay} />
              <Button
                title={busy === 'cancel' ? 'Cancelling…' : 'Cancel card payment and choose another way'}
                variant="secondary"
                disabled={!!busy}
                onPress={cancelCard}
              />
            </>
          )}
          {error && (
            <ThemedText role="alert" aria-live="assertive" type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          )}
        </Card>
      ) : (
        <>
          {memberBilling && (
            <Card>
              <ThemedText type="smallBold">Charge to my member account</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {request.bookingType === 'recurring' && slot
                  ? `Adds ${price ? dollars(price.cents) : 'the price'} for each of the ${lessons} lessons to member account ${family?.memberId ?? ''}. Each lesson goes on the statement for the month it happens, with your other club charges.`
                  : `Adds ${price ? dollars(price.cents) : 'the lesson'} to member account ${family?.memberId ?? ''}. It goes on your monthly club statement with your other club charges.`}{' '}
                Nothing to pay now.
              </ThemedText>
              <Button title="Book and charge my account" disabled={!!busy} onPress={askMember} />
            </Card>
          )}
          {cardReady && (
            <Button
              title={busy === 'card' ? 'Opening secure checkout…' : `${memberBilling ? 'Or pay' : 'Pay'} ${totalCents !== undefined ? dollars(totalCents) : ''} by card`}
              variant={memberBilling ? 'secondary' : 'primary'}
              disabled={!!busy}
              onPress={askCard}
            />
          )}
          {!cardReady && !memberBilling && (
            <ThemedText type="small">Ask the front desk to finish booking this lesson.</ThemedText>
          )}
          {outcome === 'cancelled' && (
            <ThemedText type="small" themeColor="textSecondary">
              Payment was cancelled. No money was taken.
            </ThemedText>
          )}
          {error && (
            <ThemedText role="alert" aria-live="assertive" type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          )}
          {cardReady && (
            <ThemedText type="small" themeColor="textSecondary">
              {mode === 'sample'
                ? 'Sample checkout: no money moves while the club is testing.'
                : `Secure checkout by Stripe. Pay by card${Platform.OS === 'ios' ? ' or Apple Pay' : ', Apple Pay or Google Pay'}. Your card details never touch this app.`}
            </ThemedText>
          )}
          {cardReady && mode === 'stripe-test' && (
            <ThemedText type="small" themeColor="textSecondary">
              Test mode: use card 4242 4242 4242 4242, any future date and any 3-digit code.
            </ThemedText>
          )}
        </>
      )}
      <LegalFooter />
    </Screen>
  );
}

function Line({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <View style={styles.line}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
        {label}
      </ThemedText>
      <ThemedText type="small" style={{ flex: 1 }}>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', gap: Spacing.two },
  label: { width: 90, flexShrink: 0 },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.one },
  totalRight: { alignItems: 'flex-end' },
  amount: { ...Type.stat, fontVariant: ['tabular-nums'] },
});
