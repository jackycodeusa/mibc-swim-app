import { useState } from 'react';
import { View } from 'react-native';

import { Button, EmptyState, formatWhen, Section } from '@/components/basics';
import { Box, BoxGrid } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getInstructor, getRequests, getSlots, getSwimmers, pickUpRequest } from '@/data/api';
import { useData } from '@/data/use-data';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { isEligible, matchLevel } from '@/features/scheduling/matching';
import { useTheme } from '@/hooks/use-theme';
import { nextStart } from '@/features/scheduling/series';
import type { Request, Slot, Swimmer } from '@/types/booking';

/**
 * Requests families opened to any eligible instructor. The instructor picks
 * one up by choosing one of their open times; it then goes to a manager for
 * approval, like any other request.
 */
export function OpenRequests({ instructorId }: { instructorId: string }) {
  const { data: requests } = useData(() => getRequests({ openToAny: true }));
  const { data: me } = useData(() => getInstructor(instructorId), [instructorId]);
  const ids = requests && [...new Set(requests.map((r) => r.swimmerId))].sort();
  const { data: swimmers } = useData(() => (ids ? getSwimmers({ ids }) : Promise.resolve(undefined)), [ids]);
  const swimmerOf = new Map(swimmers?.map((s) => [s.id, s]));
  const { data: slots } = useData(() => getSlots({ instructorId, status: 'open' }), [instructorId]);

  const eligible = (requests ?? [])
    .map((r) => ({ r, swimmer: swimmerOf.get(r.swimmerId) }))
    .filter((x): x is { r: Request; swimmer: Swimmer } => !!x.swimmer && !!me && isEligible(me, x.swimmer));

  return (
    <Section title="Open to any instructor" hint="Pick one up into one of your open times. A manager approves it.">
      {!requests || !swimmers || !me ? (
        <ThemedText type="small" themeColor="textSecondary">
          Loading…
        </ThemedText>
      ) : eligible.length === 0 ? (
        <EmptyState title="Nothing waiting that matches the levels you teach." />
      ) : (
        <BoxGrid min={300} hug>
          {eligible.map(({ r, swimmer }) => <PickUpCard key={r.id} request={r} swimmer={swimmer} slots={slots ?? []} />)}
        </BoxGrid>
      )}
    </Section>
  );
}

function PickUpCard({ request, swimmer, slots }: { request: Request; swimmer: Swimmer; slots: Slot[] }) {
  const theme = useTheme();
  const lessonType = request.lessonType ?? 'private';
  const fits = slots.filter(
    (s) =>
      s.lengthMinutes === request.lengthMinutes &&
      s.bookingType === request.bookingType &&
      (s.lessonType ?? 'private') === lessonType,
  );
  const [slotId, setSlotId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function pickUp() {
    if (!slotId) return;
    setError(undefined);
    setBusy(true);
    try {
      await pickUpRequest(request.id, slotId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box>
      <ThemedText type="smallBold">
        {swimmer.name}, age {swimmer.age}, {LEVEL_LABEL[matchLevel(swimmer)]}
        {swimmer.assessedLevel ? ' (assessed)' : ''}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {request.lengthMinutes} min, {request.bookingType === 'recurring' ? 'weekly' : 'one-time'},{' '}
        {request.lessonType === 'semi-private' ? 'semi-private' : 'private'}
        {request.preferredTimes ? `, Works for them: ${request.preferredTimes}` : ''}
      </ThemedText>
      {swimmer.notes ? (
        <ThemedText type="small">
          <ThemedText type="smallBold">Notes: </ThemedText>
          {swimmer.notes}
        </ThemedText>
      ) : null}
      {fits.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Open a {request.lengthMinutes}-minute {request.bookingType === 'recurring' ? 'weekly' : 'one-time'}{' '}
          {lessonType === 'semi-private' ? 'semi-private' : 'private'} time first, then pick this up.
        </ThemedText>
      ) : (
        <View style={{ gap: Spacing.two }}>
          <Chips
            options={fits.map((s) => ({ value: s.id, label: formatWhen(nextStart(s)) }))}
            value={slotId}
            onChange={setSlotId}
          />
          <Button
            title={busy ? 'Sending…' : 'Pick up for manager review'}
            disabled={busy || !slotId}
            onPress={pickUp}
          />
        </View>
      )}
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </Box>
  );
}
