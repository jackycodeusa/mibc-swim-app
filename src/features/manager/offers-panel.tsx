import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, formatWhen, Section } from '@/components/basics';
import { Box, BoxGrid, Fact } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Spacing, Type } from '@/constants/theme';
import {
  getFamilies,
  getInstructors,
  getOffers,
  getRequests,
  getSlots,
  getSwimmers,
  releaseOfferFallback,
  sendOffer,
  withdrawOffer,
} from '@/data/api';
import { useSlotLookup, useSwimmerLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { formatShortTime } from '@/features/calendar/dates';
import { repeatText } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { adjacentRuns, suggestMatches } from '@/features/scheduling/matching';
import { LoadError } from '@/features/records/load-error';
import { addMinutesTo, firstClash, nextStart } from '@/features/scheduling/series';
import { Tag } from '@/features/vouchers/tag';
import { useTheme } from '@/hooks/use-theme';
import type { Family, Instructor, Offer, Request, Slot, Swimmer } from '@/types/booking';

const LIVE = ['pending', 'approved', 'confirmed'];

/**
 * The manager's offers: review suggested weekly matches for waitlist swimmers,
 * offer back-to-back times to families who already have that instructor (with
 * extra times held back until released), and follow up on sent offers.
 * Nothing reaches a family until the manager sends it.
 */
export function OffersPanel() {
  // Only times still ahead: one that has passed can't be offered.
  const { data: slots, error: e1 } = useData(() => getSlots({ status: 'open', ahead: true }));
  const { data: waitlist, error: e2 } = useData(async () => {
    const swimmers = await getSwimmers({ onWaitlist: true });
    return { swimmers, requests: await getRequests({ swimmerIds: swimmers.map((s) => s.id) }) };
  });
  const { data: instructors, error: e3 } = useData(() => getInstructors());
  const { data: offers, error: e4 } = useData(() => getOffers());

  if (!slots || !waitlist || !instructors || !offers) {
    // A quiet line while loading; if a load fails, say so with a Try again button instead of waiting forever.
    const failed = e1 ?? e2 ?? e3 ?? e4;
    return failed ? (
      <LoadError what="Offers" error={failed} />
    ) : (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }
  const openOffers = offers.filter((o) => o.status === 'open');
  // Times already in an open offer aren't suggested again.
  const offered = new Set(openOffers.flatMap((o) => [...o.slotIds, ...o.fallbackSlotIds]));
  const free = slots.filter((s) => !offered.has(s.id));

  return (
    <View style={styles.wrap}>
      <WaitlistMatches {...waitlist} slots={free} instructors={instructors} offers={openOffers} />
      <BackToBack slots={free} instructors={instructors} />
      <SentOffers offers={offers} instructors={instructors} />
    </View>
  );
}

function WaitlistMatches({
  swimmers,
  slots,
  instructors,
  requests,
  offers,
}: {
  swimmers: Swimmer[];
  slots: Slot[];
  instructors: Instructor[];
  /** The waitlist swimmers' own requests. */
  requests: Request[];
  offers: Offer[];
}) {
  const offered = new Set(offers.flatMap((o) => o.swimmerIds));
  const booked = new Set(requests.filter((r) => r.bookingType === 'recurring' && (r.status === 'approved' || r.status === 'confirmed')).map((r) => r.swimmerId));
  const waitlist = swimmers.filter((s) => !offered.has(s.id) && !booked.has(s.id));
  const weekly = slots.filter((s) => s.bookingType === 'recurring');
  const busyWith = new Map<string, string[]>();
  for (const r of requests) {
    if (r.slotId && LIVE.includes(r.status)) busyWith.set(r.swimmerId, [...(busyWith.get(r.swimmerId) ?? []), r.slotId]);
  }
  return (
    <Section
      title="Suggested weekly matches"
      hint="Waitlist swimmers matched to open weekly times.">
      {waitlist.length === 0 ? (
        <EmptyState title="No waitlist swimmers need a weekly time." hint="New families who join the waitlist are matched here." />
      ) : (
        <BoxGrid min={440}>
          {waitlist.map((swimmer) => (
            <SwimmerMatches key={swimmer.id} swimmer={swimmer} slots={weekly} instructors={instructors} busyWith={busyWith.get(swimmer.id)} />
          ))}
        </BoxGrid>
      )}
    </Section>
  );
}

/** One waitlist swimmer and the open weekly times that suit them best. */
function SwimmerMatches({ swimmer, slots, instructors, busyWith = [] }: { swimmer: Swimmer; slots: Slot[]; instructors: Instructor[]; busyWith?: string[] }) {
  const { data } = useData(async () => {
    const [families, lessons] = await Promise.all([getFamilies({ ids: [swimmer.familyId] }), getSlots({ ids: busyWith })]);
    return { family: families[0] as Family | undefined, lessons };
  }, [swimmer.familyId, busyWith]);
  const matches =
    data &&
    suggestMatches({
      swimmer,
      family: data.family,
      instructors,
      slots,
      busy: (slot) => data.lessons.some((other) => !!firstClash(slot, other)),
    }).slice(0, 3);
  return (
    <Box>
      <ThemedText type="smallBold" style={styles.title}>
        {swimmer.name}
      </ThemedText>
      <Fact label="Age" value={swimmer.age} />
      {!matches ? (
        <ThemedText type="small" themeColor="textSecondary">
          Loading…
        </ThemedText>
      ) : matches.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No open weekly time fits yet.
        </ThemedText>
      ) : (
        matches.map((m) => <MatchOption key={m.slot.id} title={m.instructor.name} when={`${repeatText(m.slot)}, ${formatShortTime(m.slot.start)}`} why={m.reasons.join('. ')} input={{ kind: 'recurring-match', slotIds: [m.slot.id], swimmerIds: [swimmer.id] }} />)
      )}
    </Box>
  );
}

function BackToBack({ slots, instructors }: { slots: Slot[]; instructors: Instructor[] }) {
  const runs = adjacentRuns(slots);
  const coach = new Map(instructors.map((i) => [i.id, i]));
  return (
    <Section
      title="Back-to-back openings"
      hint="Open times end to end, for families who already have this instructor.">
      {runs.length === 0 ? (
        <EmptyState title="No back-to-back open times." hint="They show here when an instructor opens two or more times in a row." />
      ) : (
        <BoxGrid min={440}>
          {runs.map((run) => (
            <RunBox key={run[0].id} run={run} instructor={coach.get(run[0].instructorId)} />
          ))}
        </BoxGrid>
      )}
    </Section>
  );
}

/** Loads the instructor's own swimmers, then shows the card (which starts with all of them picked). */
function RunBox({ run, instructor }: { run: Slot[]; instructor?: Instructor }) {
  const { instructorId } = run[0];
  const { data: swimmers } = useData(() => getSwimmers({ instructorId }), [instructorId]);
  if (swimmers) return <RunCard run={run} instructor={instructor} swimmers={swimmers} />;
  return (
    <Box>
      <ThemedText type="smallBold" style={styles.title}>
        {instructor?.name ?? 'Instructor'}
      </ThemedText>
      <Fact label="From" value={formatWhen(run[0].start)} />
    </Box>
  );
}

function MatchOption({ title, when, why, input }: { title: string; when: string; why: string; input: Parameters<typeof sendOffer>[0] }) {
  const theme = useTheme();
  return (
    <View style={[styles.option, { borderTopColor: theme.backgroundSelected }]}>
      <ThemedText type="smallBold">{title}</ThemedText>
      <ThemedText type="small">{when}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {why}
      </ThemedText>
      <SendButton title="Send offer" input={input} />
    </View>
  );
}

function RunCard({ run, instructor, swimmers }: { run: Slot[]; instructor?: Instructor; swimmers: Swimmer[] }) {
  const [who, setWho] = useState<string[]>(swimmers.map((s) => s.id));
  // Offer as many times as families first; hold the rest back.
  const [held, setHeld] = useState<string[]>(run.slice(Math.max(1, swimmers.length)).map((s) => s.id));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const now = run.filter((s) => !held.includes(s.id)).map((s) => s.id);
  // Siblings share a family: count families, not swimmers.
  const familyCount = new Set(swimmers.filter((s) => who.includes(s.id)).map((s) => s.familyId)).size;

  return (
    <Box>
      <ThemedText type="smallBold" style={styles.title}>
        {instructor?.name ?? 'Instructor'}
      </ThemedText>
      <Fact label="From" value={formatWhen(run[0].start)} />
      {/* When the last lesson ends, not when it starts. */}
      <Fact label="Until" value={formatShortTime(addMinutesTo(run[run.length - 1].start, run[run.length - 1].lengthMinutes))} />
      <ThemedText type="small" themeColor="textSecondary">
        Untick a time to hold it back.
      </ThemedText>
      <Chips
        options={run.map((s) => ({ value: s.id, label: `${formatShortTime(s.start)}${held.includes(s.id) ? ' (held back)' : ''}` }))}
        values={now}
        onChange={(id) => setHeld((h) => toggle(h, id))}
      />
      {swimmers.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No families have this instructor yet.
        </ThemedText>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Send to:
          </ThemedText>
          <Chips options={swimmers.map((s) => ({ value: s.id, label: s.name }))} values={who} onChange={(id) => setWho((w) => toggle(w, id))} />
          <SendButton
            title={`Offer ${now.length} time${now.length === 1 ? '' : 's'} to ${familyCount} famil${familyCount === 1 ? 'y' : 'ies'}${familyCount !== who.length ? ` (${who.length} swimmers)` : ''}`}
            disabled={now.length === 0 || who.length === 0}
            input={{ kind: 'back-to-back', slotIds: now, fallbackSlotIds: held, swimmerIds: who }}
          />
        </>
      )}
    </Box>
  );
}

function SendButton({
  title,
  input,
  disabled,
}: {
  title: string;
  input: Parameters<typeof sendOffer>[0];
  disabled?: boolean;
}) {
  return <ActionButton title={title} disabled={disabled} run={() => sendOffer(input)} />;
}

function ActionButton({
  title,
  run,
  disabled,
  variant,
}: {
  title: string;
  run: () => Promise<unknown>;
  disabled?: boolean;
  variant?: 'secondary';
}) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <View style={{ gap: Spacing.one }}>
      <Button
        title={busy ? 'Saving…' : title}
        variant={variant}
        disabled={busy || disabled}
        onPress={async () => {
          setError(undefined);
          setBusy(true);
          try {
            await run();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      {error && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
    </View>
  );
}

function SentOffers({ offers, instructors }: { offers: Offer[]; instructors: Instructor[] }) {
  if (offers.length === 0) return null;
  const coach = new Map(instructors.map((i) => [i.id, i.name]));
  return (
    <Section title="Sent offers">
      <BoxGrid min={320}>
        {offers.map((o) => (
          <SentOffer key={o.id} offer={o} instructorName={coach.get(o.instructorId)} />
        ))}
      </BoxGrid>
    </Section>
  );
}

function SentOffer({ offer: o, instructorName }: { offer: Offer; instructorName?: string }) {
  const slotOf = useSlotLookup();
  const swimmerOf = useSwimmerLookup();
  const time = (id: string) => {
    const s = slotOf(id);
    return s ? formatWhen(nextStart(s)) : '…';
  };
  return (
    <Box>
      <View style={styles.head}>
        <ThemedText type="smallBold" style={[styles.title, { flex: 1 }]}>
          {instructorName}
        </ThemedText>
        {o.status === 'open' ? <Tag label="Waiting" tone="waiting" /> : <Tag label="Closed" tone="neutral" />}
      </View>
      <Fact label="Type" value={o.kind === 'recurring-match' ? 'Weekly match' : 'Back-to-back'} />
      <Fact label="Offered" value={o.slotIds.map(time).join('\n')} />
      {o.fallbackSlotIds.length > 0 && (
        <Fact label={o.fallbackReleasedAt ? 'Released' : 'Held back'} value={o.fallbackSlotIds.map(time).join('\n')} />
      )}
      {o.swimmerIds.map((id) => {
        const reply = o.replies.find((x) => x.swimmerId === id);
        return (
          <Fact
            key={id}
            label={swimmerOf(id)?.name ?? 'Swimmer'}
            value={reply ? (reply.answer === 'accepted' ? `Took ${time(reply.slotId ?? '')}` : 'Said no thanks') : 'No answer yet'}
          />
        );
      })}
      <View style={{ flex: 1 }} />
      {o.status === 'open' && (
        <View style={styles.row}>
          {o.fallbackSlotIds.length > 0 && !o.fallbackReleasedAt && (
            <ActionButton title="Release held-back times" run={() => releaseOfferFallback(o.id)} />
          )}
          <ActionButton title="Withdraw" variant="secondary" run={() => withdrawOffer(o.id)} />
        </View>
      )}
    </Box>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: Type.cardTitle,
  option: { borderTopWidth: BorderWidth, paddingTop: Spacing.three, marginTop: Spacing.two, gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', marginTop: Spacing.two },
});
