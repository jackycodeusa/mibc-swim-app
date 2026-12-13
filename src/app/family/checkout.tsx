import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, PageHeader, Screen, StatusPill } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getInstructors, getRequests, getSettings, getSlots, getSwimmers } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { formatLongDate, formatTimeRange } from '@/features/calendar/dates';
import { openCheckout, type CheckoutOutcome } from '@/features/payments/open-checkout';
import { dollars, LESSON_TYPE_LABEL, lessonPrice } from '@/features/payments/price';
import { lessonCount } from '@/features/scheduling/series';
import { useTheme } from '@/hooks/use-theme';

/**
 * Pay for an approved lesson. One summary, one Pay button. Stripe's secure
 * page takes the card (or Apple Pay / Google Pay), and the lesson is booked
 * as soon as Stripe confirms the payment.
 */
export default function Checkout() {
  const theme = useTheme();
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const familyId = useSession()?.accountId ?? '';
  const { data: requests } = useData(() => getRequests({ familyId }), [familyId]);
  const { data: slots } = useData(() => getSlots());
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: instructors } = useData(() => getInstructors());
  const { data: settings } = useData(() => getSettings());
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CheckoutOutcome>();
  const [error, setError] = useState<string>();

  const request = requests?.find((r) => r.id === requestId);
  const slot = slots?.find((s) => s.id === request?.slotId);
  const swimmer = swimmers?.find((s) => s.id === request?.swimmerId);
  const instructor = instructors?.find((i) => i.id === (request?.instructorId ?? slot?.instructorId));
  const mode = settings?.paymentsMode ?? 'sample';
  const price = request ? lessonPrice(instructor, request.lessonType, request.lengthMinutes) : undefined;
  const booked = request?.status === 'confirmed';

  if (!request) {
    return (
      <Screen>
        <ThemedText>{requests ? 'This request was not found.' : 'Loading…'}</ThemedText>
      </Screen>
    );
  }

  async function pay() {
    setError(undefined);
    setBusy(true);
    try {
      setOutcome(await openCheckout(request!.id, mode));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const waiting = !booked && (outcome === 'paid' || outcome === 'opened');

  return (
    <Screen>
      <PageHeader
        title={booked ? 'You’re booked!' : 'Pay and book'}
        subtitle={booked ? 'The lesson is on your calendar. See you at the pool.' : 'Check the details, then pay to confirm the lesson.'}
      />

      <Card>
        <Line label="Swimmer" value={swimmer?.name} />
        <Line label="Instructor" value={instructor?.name} />
        {slot && <Line label="Date" value={formatLongDate(slot.start)} />}
        {slot && <Line label="Time" value={formatTimeRange(slot.start, slot.lengthMinutes)} />}
        <Line label="Lesson" value={`${LESSON_TYPE_LABEL[request.lessonType ?? 'private']}, ${request.lengthMinutes} minutes`} />
        <Line
          label="Repeats"
          value={request.bookingType === 'recurring' && slot ? `Weekly, ${lessonCount(slot)} lessons` : 'One-time lesson'}
        />
        {price && (
          <View style={styles.total}>
            <ThemedText type="smallBold">Total</ThemedText>
            <ThemedText style={styles.amount}>{dollars(request.amountCents ?? price.cents)}</ThemedText>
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
        <Button title="Back to my lessons" onPress={() => router.back()} />
      ) : request.status !== 'approved' ? (
        <ThemedText type="small">Payment opens after a manager approves this request.</ThemedText>
      ) : waiting ? (
        <Card>
          <ThemedText type="smallBold">Waiting for Stripe to confirm…</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {outcome === 'opened'
              ? 'Finish paying in the Stripe window. This page updates by itself when the payment goes through.'
              : 'Payment received. Your lesson will show as booked in a few seconds.'}
          </ThemedText>
          {outcome === 'opened' && <Button title="Open the payment window again" variant="secondary" onPress={pay} />}
        </Card>
      ) : (
        <>
          <Button
            title={busy ? 'Opening secure checkout…' : `Pay ${price ? dollars(price.cents) : ''} securely`}
            disabled={busy}
            onPress={pay}
          />
          {outcome === 'cancelled' && (
            <ThemedText type="small" themeColor="textSecondary">
              Payment was cancelled. No money was taken.
            </ThemedText>
          )}
          {error && (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary">
            {mode === 'sample'
              ? 'Sample checkout: no money moves while the club is testing.'
              : '🔒 Secure checkout by Stripe. Pay by card, Apple Pay or Google Pay. Your card details never touch this app.'}
          </ThemedText>
          {mode === 'stripe-test' && (
            <ThemedText type="small" themeColor="textSecondary">
              Test mode: use card 4242 4242 4242 4242, any future date and any 3-digit code.
            </ThemedText>
          )}
        </>
      )}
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
  label: { width: 90 },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.one },
  amount: { fontSize: 22, lineHeight: 28, fontWeight: 700 },
});
