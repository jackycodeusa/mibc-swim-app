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
import { useData } from '@/data/use-data';
import { formatShortTime } from '@/features/calendar/dates';
import { repeatText } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { adjacentRuns, suggestMatches } from '@/features/scheduling/matching';
import { LoadError } from '@/features/records/load-error';
import { addMinutesTo, firstClash } from '@/features/scheduling/series';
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
  const { data: slots, error: e1 } = useData(() => getSlots());
  const { data: swimmers, error: e2 } = useData(() => getSwimmers());
  const { data: instructors, error: e3 } = useData(() => getInstructors());
  const { data: families } = useData(() => getFamilies());
  const { data: requests, error: e4 } = useData(() => getRequests());
  const { data: offers, error: e5 } = useData(() => getOffers());

  if (!slots || !swimmers || !instructors || !requests || !offers) {
    // A quiet line while loading; if a load fails, say so with a Try again button instead of waiting forever.
    const failed = e1 ?? e2 ?? e3 ?? e4 ?? e5;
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
      <WaitlistMatches swimmers={swimmers} slots={free} instructors={instructors} requests={requests} allSlots={slots} families={families ?? []} offers={openOffers} />
      <BackToBack slots={free} swimmers={swimmers} instructors={instructors} />
      <SentOffers offers={offers} slots={slots} swimmers={swimmers} instructors={instructors} />
    </View>
  );
}

function WaitlistMatches({
  swimmers,
  slots,
  allSlots,
  instructors,
  requests,
  families,
  offers,
}: {
  swimmers: Swimmer[];
  slots: Slot[];
  allSlots: Slot[];
  instructors: Instructor[];
  requests: Request[];
  families: Family[];
  offers: Offer[];
}) {
  const waitlist = swimmers.filter(
    (s) => s.onWaitlist && !offers.some((o) => o.swimmerIds.includes(s.id)) && !requests.some((r) => r.swimmerId === s.id && r.bookingType === 'recurring' && ['approved', 'confirmed'].includes(r.status)),
  );
  return (
    <Section
      title="Suggested weekly matches"
      hint="Waitlist swimmers matched to open weekly times.">
      {waitlist.length === 0 ? (
        <EmptyState title="No waitlist swimmers need a weekly time." hint="New families who join the waitlist are matched here." />
      ) : (
        <BoxGrid min={440}>
        {waitlist.map((swimmer) => {
          const busy = (slot: Slot) =>
            requests.some((r) => {
              if (r.swimmerId !== swimmer.id || !LIVE.includes(r.status)) return false;
              const other = allSlots.find((x) => x.id === r.slotId);
              return !!other && !!firstClash(slot, other);
            });
          const matches = suggestMatches({
            swimmer,
            family: families.find((f) => f.id === swimmer.familyId),
            instructors,
            slots,
            busy,
          }).slice(0, 3);
          return (
            <Box key={swimmer.id}>
              <ThemedText type="smallBold" style={styles.title}>
                {swimmer.name}
              </ThemedText>
              <Fact label="Age" value={swimmer.age} />
              {matches.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  No open weekly time fits yet.
                </ThemedText>
              ) : (
                matches.map((m) => <MatchOption key={m.slot.id} title={m.instructor.name} when={`${repeatText(m.slot)}, ${formatShortTime(m.slot.start)}`} why={m.reasons.join('. ')} input={{ kind: 'recurring-match', slotIds: [m.slot.id], swimmerIds: [swimmer.id] }} />)
              )}
            </Box>
          );
        })}
        </BoxGrid>
      )}
    </Section>
  );
}

function BackToBack({ slots, swimmers, instructors }: { slots: Slot[]; swimmers: Swimmer[]; instructors: Instructor[] }) {
  const runs = adjacentRuns(slots);
  return (
    <Section
      title="Back-to-back openings"
      hint="Open times end to end, for families who already have this instructor.">
      {runs.length === 0 ? (
        <EmptyState title="No back-to-back open times." hint="They show here when an instructor opens two or more times in a row." />
      ) : (
        <BoxGrid min={440}>
        {runs.map((run) => (
          <RunCard
            key={run[0].id}
            run={run}
            instructor={instructors.find((i) => i.id === run[0].instructorId)}
            swimmers={swimmers.filter((s) => s.assignedInstructorId === run[0].instructorId)}
          />
        ))}
        </BoxGrid>
      )}
    </Section>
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

function SentOffers({ offers, slots, swimmers, instructors }: { offers: Offer[]; slots: Slot[]; swimmers: Swimmer[]; instructors: Instructor[] }) {
  if (offers.length === 0) return null;
  const time = (id: string) => {
    const s = slots.find((x) => x.id === id);
    return s ? formatWhen(s.start) : id;
  };
  return (
    <Section title="Sent offers">
      <BoxGrid min={320}>
      {offers.map((o) => {
        const ins = instructors.find((i) => i.id === o.instructorId);
        return (
          <Box key={o.id}>
            <View style={styles.head}>
              <ThemedText type="smallBold" style={[styles.title, { flex: 1 }]}>
                {ins?.name}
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
                  label={swimmers.find((s) => s.id === id)?.name ?? 'Swimmer'}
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
      })}
      </BoxGrid>
    </Section>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: Type.cardTitle,
  option: { borderTopWidth: BorderWidth, paddingTop: Spacing.three, marginTop: Spacing.two, gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', marginTop: Spacing.two },
});
