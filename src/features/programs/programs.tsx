import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Section } from '@/components/basics';
import { Box, BoxGrid, Fact, Segmented } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Scale, Spacing } from '@/constants/theme';
import {
  approveProgramSignup,
  cancelProgramSignup,
  declineProgramSignup,
  getProgramSignups,
  getPrograms,
  getSettings,
  getSwimmers,
  saveProgram,
  signUpForProgram,
  type GroupProgramInput,
} from '@/data/api';
import { useFamilyLookup, useSwimmerLookup } from '@/data/lookup';
import { useData } from '@/data/use-data';
import { useBookingPopup } from '@/features/booking/booking-popup';
import { DateField } from '@/features/calendar/date-field';
import { fromKey, pacificNow } from '@/features/calendar/dates';
import { ErrorText, Field, Labeled } from '@/features/manager/field';
import { dollars } from '@/features/payments/price';
import { Tag } from '@/features/vouchers/tag';
import { LoadError } from '@/features/records/load-error';
import { MembershipNotice, useMembershipWaiting } from '@/features/family/membership-notice';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { GroupProgram, ProgramSignup, Swimmer } from '@/types/booking';

import { ageText, checkProgram, programAgeProblem, SEASON_LABEL } from './checks';

const SEASONS = (Object.keys(SEASON_LABEL) as GroupProgram['season'][]).map((value) => ({ value, label: SEASON_LABEL[value] }));

const shortDate = (key: string) => fromKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
/** "Jun 21 to Jul 1, 2027"; the first year only when the two differ. */
const dates = (p: GroupProgram) =>
  `${p.startsOn.slice(0, 4) === p.endsOn.slice(0, 4) ? shortDate(p.startsOn).replace(/, \d{4}$/, '') : shortDate(p.startsOn)} to ${shortDate(p.endsOn)}`;

/** `mine`: the program's own signups. */
function counts(p: GroupProgram, mine: ProgramSignup[]) {
  const enrolled = mine.filter((s) => s.status === 'enrolled').length;
  const pending = mine.filter((s) => s.status === 'pending').length;
  const waitlisted = mine.filter((s) => s.status === 'waitlisted').length;
  // Waiting signups hold their spot until a manager decides.
  return { enrolled, pending, waitlisted, free: Math.max(0, p.capacity - enrolled - pending) };
}

/** "4 of 12 spots left", or "Full, 3 on the waitlist". From the counts every family can see. */
function spotsText(p: GroupProgram) {
  if (p.spotsTaken === undefined) return `${p.capacity} spots`;
  const left = Math.max(0, p.capacity - p.spotsTaken);
  if (left > 0) return `${left} of ${p.capacity} spots left`;
  return `Full${p.waitlistCount ? `, ${p.waitlistCount} on the waitlist` : ''}`;
}

/** What a family sees for one swimmer's signup. */
const FAMILY_TAG: Record<Exclude<ProgramSignup['status'], 'cancelled'>, { label: string; tone: 'done' | 'waiting' | 'problem' }> = {
  pending: { label: 'Waiting for approval', tone: 'waiting' },
  enrolled: { label: 'Signed up', tone: 'done' },
  waitlisted: { label: 'On the waitlist', tone: 'waiting' },
  declined: { label: 'Not approved', tone: 'problem' },
};

/** The program's name, season and the facts both views show. */
function ProgramFacts({ p }: { p: GroupProgram }) {
  return (
    <>
      <View style={styles.top}>
        <ThemedText type="smallBold" style={styles.name}>
          {p.name}
        </ThemedText>
        <Tag label={SEASON_LABEL[p.season]} tone={p.status === 'open' ? 'done' : 'waiting'} />
      </View>
      {p.description ? (
        <ThemedText type="small" themeColor="textSecondary">
          {p.description}
        </ThemedText>
      ) : null}
      <Fact label="When" value={p.schedule} />
      <Fact label="Dates" value={dates(p)} />
      <Fact label="Ages" value={ageText(p).replace(/^Ages /, '')} />
      <Fact label="Price" value={p.priceCents ? dollars(p.priceCents) : undefined} />
    </>
  );
}

// ---- family ------------------------------------------------------------------------

/** Family: ask for spots in the year's group programs. A manager approves each one; full programs take a waitlist. */
export function FamilyPrograms({ familyId }: { familyId: string }) {
  const theme = useTheme();
  const { data: programs, error: loadError } = useData(() => getPrograms());
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: signups } = useData(() => getProgramSignups({ familyId }), [familyId]);
  const unconfirmed = useMembershipWaiting(familyId);
  const { busy, error, run } = useAction();
  const charged = useData(() => getSettings()).data?.memberBilling !== false;
  const { ask, popup } = useBookingPopup();
  /** The signup whose "are you sure?" is showing. */
  const [leaving, setLeaving] = useState<string>();
  const open = (programs ?? []).filter((p) => p.status === 'open' || signups?.some((s) => s.programId === p.id && s.status !== 'cancelled'));

  function signUp(p: GroupProgram, sw: Swimmer, full: boolean) {
    const name = sw.name.split(' ')[0];
    ask({
      title: full ? 'Join this waitlist?' : 'Request this spot?',
      facts: [
        { label: 'Swimmer', value: name },
        { label: 'Program', value: p.name },
        { label: 'When', value: p.schedule },
        { label: 'Dates', value: dates(p) },
        { label: 'Price', value: p.priceCents ? dollars(p.priceCents) : undefined },
      ],
      text: full
        ? 'The program is full. When a spot opens, it goes to a manager to approve.'
        : `A manager approves it first.${charged && p.priceCents ? ' The price goes on your member account once you’re approved.' : ''}`,
      confirm: full ? 'Confirm and join' : 'Confirm request',
      busy: 'Sending…',
      book: async () => {
        const signup = await signUpForProgram(p.id, sw.id);
        // The last spot can go while the pop-up is open, so say what really happened.
        return signup.status === 'waitlisted'
          ? { title: 'You’re on the waitlist!', text: `${name} is in line for ${p.name}. We’ll show the place in line on this page.` }
          : { title: 'Request sent!', text: `A spot is held for ${name} while a manager reviews it.` };
      },
    });
  }

  return (
    <Section
      hint={
        open.length
          ? `A manager approves each spot. Full programs take a waitlist.${charged ? ' The price goes on your member account once you’re approved.' : ''}`
          : undefined
      }>
      {popup}
      {unconfirmed && <MembershipNotice />}
      <ErrorText>{error}</ErrorText>
      {!programs && loadError ? (
        <LoadError what="Programs" error={loadError} />
      ) : programs && open.length === 0 ? (
        <EmptyState title="No programs open right now." hint="Signups for next year usually open in May." />
      ) : (
        <BoxGrid min={300}>
          {open.map((p) => {
            const full = p.spotsTaken !== undefined && p.spotsTaken >= p.capacity;
            return (
              <Box key={p.id}>
                <ProgramFacts p={p} />
                <Fact label="Spots" value={p.status === 'open' ? spotsText(p) : 'Signups closed'} />
                <View style={{ flex: 1 }} />
                <View style={[styles.swimmers, { borderTopColor: theme.backgroundSelected }]}>
                  {(swimmers ?? []).map((sw) => {
                    const signup = signups?.find((s) => s.programId === p.id && s.swimmerId === sw.id && s.status !== 'cancelled');
                    const tooYoungOrOld = programAgeProblem(p, sw.age);
                    const tag = signup && signup.status !== 'cancelled' ? FAMILY_TAG[signup.status] : undefined;
                    const price = p.priceCents ? dollars(p.priceCents) : undefined;
                    const started = p.startsOn <= pacificNow().slice(0, 10);
                    const note =
                      signup?.status === 'enrolled' && charged && price
                        ? `${price} is on your member account.${started ? '' : ' Give up the spot before the first day and it comes off.'}`
                        : signup?.status === 'pending'
                        ? 'A spot is held while a manager reviews it.'
                        : signup?.status === 'waitlisted'
                          ? `Number ${signup.waitlistPosition ?? '?'} in line. When a spot opens, it goes to a manager to approve.`
                          : !signup && tooYoungOrOld
                            ? tooYoungOrOld
                            : undefined;
                    return (
                      <View key={sw.id} style={styles.rosterItem}>
                        <View style={styles.swimmerRow}>
                          <ThemedText type="smallBold" style={{ flex: 1 }}>
                            {sw.name.split(' ')[0]}
                          </ThemedText>
                          {tag && <Tag label={tag.label} tone={tag.tone} />}
                          {!signup && !tooYoungOrOld && p.status === 'open' && !unconfirmed && (
                            <Button
                              title={full ? 'Join waitlist' : 'Request a spot'}
                              variant="secondary"
                              disabled={!!busy}
                              accessibilityLabel={`${full ? 'Join waitlist' : 'Request a spot'}: ${sw.name}, ${p.name}`}
                              onPress={() => signUp(p, sw, full)}
                            />
                          )}
                        </View>
                        {note ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            {note}
                          </ThemedText>
                        ) : null}
                        {signup &&
                          signup.status !== 'declined' &&
                          (leaving === signup.id ? (
                            <View style={styles.rosterItem}>
                              <ThemedText type="small">
                                {signup.status === 'waitlisted'
                                  ? 'Leave the line? If you ask again later, you start at the end.'
                                  : `Give up this spot? It may go to another family.${
                                      charged && signup.status === 'enrolled' && started ? ' The program has started, so the charge stays on your account.' : ''
                                    }`}
                              </ThemedText>
                              <View style={styles.buttons}>
                                <Button
                                  title={busy === signup.id ? 'Saving…' : signup.status === 'waitlisted' ? 'Yes, leave' : 'Yes, give it up'}
                                  variant="danger"
                                  disabled={!!busy}
                                  onPress={() => void run(signup.id, () => cancelProgramSignup(signup.id)).then(() => setLeaving(undefined))}
                                />
                                <Button title="Keep it" variant="secondary" disabled={!!busy} onPress={() => setLeaving(undefined)} />
                              </View>
                            </View>
                          ) : (
                            <View style={styles.buttons}>
                              <Button
                                title={
                                  signup.status === 'waitlisted'
                                    ? 'Leave waitlist'
                                    : signup.status === 'enrolled'
                                      ? 'Give up this spot'
                                      : 'Cancel request'
                                }
                                variant="secondary"
                                disabled={!!busy}
                                accessibilityLabel={`${signup.status === 'waitlisted' ? 'Leave waitlist' : 'Cancel'}: ${sw.name}, ${p.name}`}
                                onPress={() =>
                                  signup.status === 'pending' ? void run(signup.id, () => cancelProgramSignup(signup.id)) : setLeaving(signup.id)
                                }
                              />
                            </View>
                          ))}
                      </View>
                    );
                  })}
                </View>
              </Box>
            );
          })}
        </BoxGrid>
      )}
    </Section>
  );
}

// ---- manager -----------------------------------------------------------------------

const EMPTY: GroupProgramInput = { name: '', season: 'summer', schedule: '', startsOn: '', endsOn: '', capacity: 12, status: 'open' };

/** Order in a roster: waiting for approval first, then signed up, then the waitlist in line order, then declined. */
const ROSTER_ORDER: Record<ProgramSignup['status'], number> = { pending: 0, enrolled: 1, waitlisted: 2, declined: 3, cancelled: 4 };

/** Manager: the year's group programs, approving who signed up, the waitlist, and opening or closing signups. */
export function ManagerPrograms() {
  const theme = useTheme();
  const { data: programs, error: loadError } = useData(() => getPrograms());
  const { data: signups } = useData(() => getProgramSignups());
  const swimmerOf = useSwimmerLookup();
  const familyOf = useFamilyLookup();
  const { busy, error, run } = useAction();
  const [roster, setRoster] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [declining, setDeclining] = useState<{ id: string; reason: string }>();

  const swimmerName = (id: string) => swimmerOf(id)?.name ?? 'Swimmer';
  const parent = (id: string) => familyOf(id)?.guardianName ?? '';
  const byProgram = new Map<string, ProgramSignup[]>();
  for (const s of signups ?? []) {
    const list = byProgram.get(s.programId);
    if (list) list.push(s);
    else byProgram.set(s.programId, [s]);
  }
  const toApprove = (signups ?? []).filter((s) => s.status === 'pending').length;

  return (
    <View style={styles.wrap}>
      {adding ? (
        <ProgramForm onClose={() => setAdding(false)} />
      ) : (
        <View style={styles.action}>
          <Button title="Add a program" onPress={() => setAdding(true)} />
        </View>
      )}
      <ErrorText>{error}</ErrorText>
      <Section
        hint={
          toApprove ? `${toApprove} signup${toApprove === 1 ? '' : 's'} waiting for your approval. Open the roster to approve or decline.` : undefined
        }>
        {!programs && loadError ? (
          <LoadError what="Programs" error={loadError} />
        ) : !programs ? (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        ) : programs.length === 0 ? (
          <EmptyState title="No programs yet." hint="Add one above and families can ask for spots." />
        ) : (
          <BoxGrid min={300}>
            {(programs ?? []).map((p) => {
              const c = counts(p, byProgram.get(p.id) ?? []);
              const list = (byProgram.get(p.id) ?? [])
                .filter((s) => s.status !== 'cancelled')
                .sort((a, b) => ROSTER_ORDER[a.status] - ROSTER_ORDER[b.status] || a.createdAt.localeCompare(b.createdAt));
              const { id, createdAt, spotsTaken, waitlistCount, ...rest } = p;
              const showRoster = roster === p.id;
              return (
                <Box key={p.id}>
                  <ProgramFacts p={p} />
                  <Fact label="Signed up" value={`${c.enrolled} of ${p.capacity}${c.free === 0 ? ' (full)' : ''}`} />
                  <Fact label="To approve" value={c.pending ? String(c.pending) : undefined} />
                  <Fact label="Waitlist" value={c.waitlisted ? String(c.waitlisted) : undefined} />
                  <View style={{ flex: 1 }} />
                  {showRoster && (
                    <View style={[styles.swimmers, { borderTopColor: theme.backgroundSelected }]}>
                      {list.length === 0 ? (
                        <ThemedText type="small" themeColor="textSecondary">
                          Nobody yet.
                        </ThemedText>
                      ) : (
                        list.map((s) => {
                          const name = swimmerName(s.swimmerId);
                          const canApprove = s.status === 'pending' || (s.status === 'waitlisted' && c.free > 0);
                          return (
                            <View key={s.id} style={styles.rosterItem}>
                              <View style={styles.swimmerRow}>
                                <ThemedText type="small" style={{ flex: 1 }}>
                                  {name}
                                  <ThemedText type="small" themeColor="textSecondary">{`  ${parent(s.familyId)}`}</ThemedText>
                                </ThemedText>
                                {s.status === 'pending' && <Tag label="To approve" tone="waiting" />}
                                {s.status === 'enrolled' && <Tag label="Signed up" tone="done" />}
                                {s.status === 'waitlisted' && <Tag label={`Waitlist #${s.waitlistPosition ?? '?'}`} tone="waiting" />}
                                {s.status === 'declined' && <Tag label="Declined" tone="problem" />}
                              </View>
                              {declining?.id === s.id ? (
                                <View style={styles.decline}>
                                  <Field
                                    label="Reason for the family (optional)"
                                    value={declining.reason}
                                    onChangeText={(reason) => setDeclining({ id: s.id, reason })}
                                  />
                                  <View style={styles.buttons}>
                                    <Button
                                      title={busy === `decline:${s.id}` ? 'Declining…' : 'Decline'}
                                      variant="danger"
                                      disabled={!!busy}
                                      accessibilityLabel={`Decline ${name} for ${p.name}`}
                                      onPress={async () => {
                                        if (await run(`decline:${s.id}`, () => declineProgramSignup(s.id, declining.reason))) setDeclining(undefined);
                                      }}
                                    />
                                    <Button title="Keep" variant="secondary" disabled={!!busy} onPress={() => setDeclining(undefined)} />
                                  </View>
                                </View>
                              ) : (
                                s.status !== 'declined' && (
                                  <View style={styles.buttons}>
                                    {(s.status === 'pending' || s.status === 'waitlisted') && (
                                      <>
                                        <Button
                                          title={busy === `approve:${s.id}` ? 'Approving…' : 'Approve'}
                                          variant={s.status === 'pending' ? 'primary' : 'secondary'}
                                          disabled={!!busy || !canApprove}
                                          accessibilityLabel={`Approve ${name} for ${p.name}`}
                                          onPress={() => void run(`approve:${s.id}`, () => approveProgramSignup(s.id))}
                                        />
                                        <Button
                                          title="Decline"
                                          variant="secondary"
                                          disabled={!!busy}
                                          accessibilityLabel={`Decline ${name} for ${p.name}`}
                                          onPress={() => setDeclining({ id: s.id, reason: '' })}
                                        />
                                      </>
                                    )}
                                    {s.status === 'enrolled' && (
                                      <Button
                                        title={busy === `remove:${s.id}` ? 'Removing…' : 'Remove'}
                                        variant="secondary"
                                        disabled={!!busy}
                                        accessibilityLabel={`Remove ${name} from ${p.name}`}
                                        onPress={() => void run(`remove:${s.id}`, () => cancelProgramSignup(s.id))}
                                      />
                                    )}
                                  </View>
                                )
                              )}
                            </View>
                          );
                        })
                      )}
                    </View>
                  )}
                  <View style={styles.footer}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title={showRoster ? 'Hide roster' : c.pending ? `Roster (${c.pending} to approve)` : 'Roster'}
                        variant={c.pending && !showRoster ? 'primary' : 'secondary'}
                        accessibilityLabel={`Roster for ${p.name}`}
                        onPress={() => setRoster(showRoster ? undefined : p.id)}
                      />
                    </View>
                    <Button
                      title={p.status === 'open' ? 'Close signups' : 'Open signups'}
                      variant="secondary"
                      disabled={!!busy}
                      accessibilityLabel={`${p.status === 'open' ? 'Close' : 'Open'} signups for ${p.name}`}
                      onPress={() => void run(p.id, () => saveProgram({ ...rest, id, status: p.status === 'open' ? 'closed' : 'open' }))}
                    />
                  </View>
                </Box>
              );
            })}
          </BoxGrid>
        )}
      </Section>
    </View>
  );
}

function ProgramForm({ onClose }: { onClose: () => void }) {
  const [p, setP] = useState<GroupProgramInput>(EMPTY);
  const [nums, setNums] = useState({ minAge: '', maxAge: '', capacity: '12', price: '' });
  const [done, setDone] = useState<string>();
  const { busy, error, run, setError } = useAction();
  // Plain numbers only: "abc" or "1e9" stays NaN and is caught by checkProgram().
  const num = (v: string) => (v.trim() === '' ? undefined : /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : Number.NaN);
  const input: GroupProgramInput = {
    ...p,
    minAge: num(nums.minAge),
    maxAge: num(nums.maxAge),
    capacity: num(nums.capacity) ?? 0,
    priceCents: num(nums.price) === undefined ? undefined : Math.round(Number(nums.price) * 100),
  };
  return (
    <Section title="Add a program">
      <Card>
        <View style={styles.form}>
          <Field label="Name" value={p.name} placeholder="Summer group lessons, session 1" onChangeText={(name) => setP({ ...p, name })} />
          <Labeled label="Season">
            <Segmented options={SEASONS} value={p.season} onChange={(season) => setP({ ...p, season })} />
          </Labeled>
          <Field
            label="When it meets"
            value={p.schedule}
            placeholder="Mon to Thu, 10:00 to 10:45 AM"
            onChangeText={(schedule) => setP({ ...p, schedule })}
          />
          <View style={styles.pair}>
            <View style={styles.half}>
              <DateField label="First date" value={p.startsOn} onChange={(startsOn) => setP({ ...p, startsOn })} />
            </View>
            <View style={styles.half}>
              <DateField label="Last date" value={p.endsOn} min={p.startsOn || undefined} onChange={(endsOn) => setP({ ...p, endsOn })} />
            </View>
          </View>
          <View style={styles.pair}>
            <View style={styles.half}>
              <Field label="Youngest age" value={nums.minAge} keyboardType="number-pad" onChangeText={(minAge) => setNums({ ...nums, minAge })} />
            </View>
            <View style={styles.half}>
              <Field label="Oldest age" value={nums.maxAge} keyboardType="number-pad" onChangeText={(maxAge) => setNums({ ...nums, maxAge })} />
            </View>
          </View>
          <View style={styles.pair}>
            <View style={styles.half}>
              <Field label="Spots" value={nums.capacity} keyboardType="number-pad" onChangeText={(capacity) => setNums({ ...nums, capacity })} />
            </View>
            <View style={styles.half}>
              <Field label="Price ($, charged to member accounts)" value={nums.price} keyboardType="decimal-pad" onChangeText={(price) => setNums({ ...nums, price })} />
            </View>
          </View>
          <Field label="Description (optional)" value={p.description ?? ''} onChangeText={(description) => setP({ ...p, description })} />
          <View style={styles.formButtons}>
            <Button
              title={busy ? 'Saving…' : 'Add program'}
              disabled={!!busy}
              onPress={async () => {
                setDone(undefined);
                const problem = checkProgram(input);
                if (problem) return setError(problem);
                if (await run('add', () => saveProgram(input))) {
                  setDone(`Added ${input.name.trim()}. Families can ask for spots now; you approve each one here.`);
                  setP(EMPTY);
                  setNums({ minAge: '', maxAge: '', capacity: '12', price: '' });
                }
              }}
            />
            <Button title={done ? 'Done' : 'Cancel'} variant="secondary" disabled={!!busy} onPress={onClose} />
          </View>
          {done && <ThemedText type="small">{done}</ThemedText>}
          <ErrorText>{error}</ErrorText>
        </View>
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.four },
  wrap: { gap: Spacing.three },
  action: { alignSelf: 'flex-start' },
  formButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  name: { flex: 1, ...Scale.body },
  swimmers: { borderTopWidth: BorderWidth, paddingTop: Spacing.two, marginTop: Spacing.two, gap: Spacing.two },
  swimmerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  rosterItem: { gap: Spacing.one },
  decline: { gap: Spacing.one },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.two },
  footer: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  pair: { flexDirection: 'row', gap: Spacing.three, flexWrap: 'wrap' },
  half: { flexGrow: 1, flexBasis: 160, gap: Spacing.one },
});
