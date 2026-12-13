import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, formatWhen, List, ListRow, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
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
import { firstClash } from '@/features/scheduling/series';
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
  const { data: slots } = useData(() => getSlots());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: instructors } = useData(() => getInstructors());
  const { data: families } = useData(() => getFamilies());
  const { data: requests } = useData(() => getRequests());
  const { data: offers } = useData(() => getOffers());

  if (!slots || !swimmers || !instructors || !requests || !offers) {
    return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;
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
      hint="Waitlist swimmers matched to open weekly times by level (a coach’s assessment first), age, the family’s instructor preference and the time. Review, then send the offer.">
      {waitlist.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No waitlist swimmers need a weekly time right now.
        </ThemedText>
      ) : (
        waitlist.map((swimmer) => {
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
            <Card key={swimmer.id}>
              <ThemedText type="smallBold">
                {swimmer.name}, age {swimmer.age}
              </ThemedText>
              {matches.length === 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  No open weekly time fits yet. Ask an eligible instructor to open one.
                </ThemedText>
              ) : (
                <List>
                  {matches.map((m, i) => (
                    <ListRow
                      key={m.slot.id}
                      first={i === 0}
                      title={`${m.instructor.name} · ${repeatText(m.slot)}, ${formatShortTime(m.slot.start)}`}
                      detail={m.reasons.join(' · ')}
                      right={<SendButton title="Send offer" input={{ kind: 'recurring-match', slotIds: [m.slot.id], swimmerIds: [swimmer.id] }} />}
                    />
                  ))}
                </List>
              )}
            </Card>
          );
        })
      )}
    </Section>
  );
}

function BackToBack({ slots, swimmers, instructors }: { slots: Slot[]; swimmers: Swimmer[]; instructors: Instructor[] }) {
  const runs = adjacentRuns(slots);
  return (
    <Section
      title="Back-to-back openings"
      hint="Open times that sit end to end. Offer them to the families who already have this instructor, so lessons stack. Hold some back and release them only if the first times don’t work.">
      {runs.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No back-to-back open times right now.
        </ThemedText>
      ) : (
        runs.map((run) => (
          <RunCard
            key={run[0].id}
            run={run}
            instructor={instructors.find((i) => i.id === run[0].instructorId)}
            swimmers={swimmers.filter((s) => s.assignedInstructorId === run[0].instructorId)}
          />
        ))
      )}
    </Section>
  );
}

function RunCard({ run, instructor, swimmers }: { run: Slot[]; instructor?: Instructor; swimmers: Swimmer[] }) {
  const [who, setWho] = useState<string[]>(swimmers.map((s) => s.id));
  // Offer as many times as families first; hold the rest back.
  const [held, setHeld] = useState<string[]>(run.slice(Math.max(1, swimmers.length)).map((s) => s.id));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const now = run.filter((s) => !held.includes(s.id)).map((s) => s.id);

  return (
    <Card>
      <ThemedText type="smallBold">
        {instructor?.name ?? 'Instructor'} · {formatWhen(run[0].start)} to {formatShortTime(run[run.length - 1].start)}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Tap a time to hold it back (or offer it now).
      </ThemedText>
      <Chips
        options={run.map((s) => ({ value: s.id, label: `${formatShortTime(s.start)}${held.includes(s.id) ? ' · held back' : ''}` }))}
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
            title={`Offer ${now.length} time${now.length === 1 ? '' : 's'} to ${who.length} famil${who.length === 1 ? 'y' : 'ies'}`}
            disabled={now.length === 0 || who.length === 0}
            input={{ kind: 'back-to-back', slotIds: now, fallbackSlotIds: held, swimmerIds: who }}
          />
        </>
      )}
    </Card>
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
      {offers.map((o) => {
        const ins = instructors.find((i) => i.id === o.instructorId);
        return (
          <Card key={o.id}>
            <View style={styles.head}>
              <ThemedText type="smallBold" style={{ flex: 1 }}>
                {o.kind === 'recurring-match' ? 'Weekly match' : 'Back-to-back'} · {ins?.name}
              </ThemedText>
              {o.status === 'open' ? <Tag label="Waiting" tone="waiting" /> : <Tag label="Closed" tone="done" />}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Offered: {o.slotIds.map(time).join(', ')}
              {o.fallbackSlotIds.length
                ? ` · ${o.fallbackReleasedAt ? 'Released' : 'Held back'}: ${o.fallbackSlotIds.map(time).join(', ')}`
                : ''}
            </ThemedText>
            {o.swimmerIds.map((id) => {
              const reply = o.replies.find((x) => x.swimmerId === id);
              return (
                <ThemedText key={id} type="small">
                  {swimmers.find((s) => s.id === id)?.name ?? 'Swimmer'}:{' '}
                  {reply ? (reply.answer === 'accepted' ? `took ${time(reply.slotId ?? '')}` : 'said no thanks') : 'no answer yet'}
                </ThemedText>
              );
            })}
            {o.status === 'open' && (
              <View style={styles.row}>
                {o.fallbackSlotIds.length > 0 && !o.fallbackReleasedAt && (
                  <ActionButton title="Release held-back times" run={() => releaseOfferFallback(o.id)} />
                )}
                <ActionButton title="Withdraw" variant="secondary" run={() => withdrawOffer(o.id)} />
              </View>
            )}
          </Card>
        );
      })}
    </Section>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.four },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', marginTop: Spacing.two },
});
