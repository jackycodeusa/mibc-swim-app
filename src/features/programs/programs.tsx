import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Section } from '@/components/basics';
import { Box, BoxGrid, Fact, Segmented } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { BorderWidth, Spacing } from '@/constants/theme';
import {
  cancelProgramSignup,
  getFamilies,
  getProgramSignups,
  getPrograms,
  getSwimmers,
  saveProgram,
  signUpForProgram,
  type GroupProgramInput,
} from '@/data/api';
import { useData } from '@/data/use-data';
import { fromKey } from '@/features/calendar/dates';
import { ErrorText, Field } from '@/features/manager/field';
import { dollars } from '@/features/payments/price';
import { Tag } from '@/features/vouchers/tag';
import { LoadError } from '@/features/records/load-error';
import { useAction } from '@/hooks/use-action';
import { useTheme } from '@/hooks/use-theme';
import type { GroupProgram, ProgramSignup } from '@/types/booking';

import { ageText, checkProgram, programAgeProblem, SEASON_LABEL } from './checks';

const SEASONS = (Object.keys(SEASON_LABEL) as GroupProgram['season'][]).map((value) => ({ value, label: SEASON_LABEL[value] }));

const shortDate = (key: string) => fromKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const dates = (p: GroupProgram) => `${shortDate(p.startsOn)} to ${shortDate(p.endsOn)}`;

function counts(p: GroupProgram, signups: ProgramSignup[]) {
  const mine = signups.filter((s) => s.programId === p.id);
  const enrolled = mine.filter((s) => s.status === 'enrolled').length;
  const waitlisted = mine.filter((s) => s.status === 'waitlisted').length;
  return { enrolled, waitlisted, full: enrolled >= p.capacity };
}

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
      <Fact label="Ages" value={ageText(p)} />
      <Fact label="Price" value={p.priceCents ? dollars(p.priceCents) : undefined} />
    </>
  );
}

// ---- family ------------------------------------------------------------------------

/** Family: sign swimmers up for the year's group programs. */
export function FamilyPrograms({ familyId }: { familyId: string }) {
  const theme = useTheme();
  const { data: programs, error: loadError } = useData(() => getPrograms());
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { data: signups } = useData(() => getProgramSignups({ familyId }), [familyId]);
  const { busy, error, run } = useAction();
  const open = (programs ?? []).filter((p) => p.status === 'open' || signups?.some((s) => s.programId === p.id && s.status !== 'cancelled'));

  return (
    <Section hint={open.length ? 'Full programs take a waitlist.' : undefined}>
      <ErrorText>{error}</ErrorText>
      {!programs && loadError ? (
        <LoadError what="Programs" error={loadError} />
      ) : programs && open.length === 0 ? (
        <EmptyState title="No programs open right now." hint="Signups for next year usually open in May." />
      ) : (
        <BoxGrid min={300}>
          {open.map((p) => (
            <Box key={p.id}>
              <ProgramFacts p={p} />
              <View style={{ flex: 1 }} />
              <View style={[styles.swimmers, { borderTopColor: theme.backgroundSelected }]}>
                {(swimmers ?? []).map((sw) => {
                  const signup = signups?.find((s) => s.programId === p.id && s.swimmerId === sw.id && s.status !== 'cancelled');
                  const tooYoungOrOld = programAgeProblem(p, sw.age);
                  return (
                    <View key={sw.id} style={styles.swimmerRow}>
                      <View style={{ flex: 1 }}>
                        <ThemedText type="smallBold">{sw.name.split(' ')[0]}</ThemedText>
                        {!signup && tooYoungOrOld ? (
                          <ThemedText type="small" themeColor="textSecondary">
                            {tooYoungOrOld}
                          </ThemedText>
                        ) : null}
                      </View>
                      {signup ? (
                        <>
                          <Tag label={signup.status === 'enrolled' ? 'Signed up' : 'On the waitlist'} tone={signup.status === 'enrolled' ? 'done' : 'waiting'} />
                          <Button
                            title="Cancel"
                            variant="secondary"
                            disabled={!!busy}
                            accessibilityLabel={`Cancel ${sw.name} from ${p.name}`}
                            onPress={() => void run(signup.id, () => cancelProgramSignup(signup.id))}
                          />
                        </>
                      ) : (
                        <Button
                          title={busy === `${p.id}:${sw.id}` ? 'Signing up…' : 'Sign up'}
                          disabled={!!busy || !!tooYoungOrOld || p.status !== 'open'}
                          accessibilityLabel={`Sign up ${sw.name} for ${p.name}`}
                          onPress={() => void run(`${p.id}:${sw.id}`, () => signUpForProgram(p.id, sw.id))}
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            </Box>
          ))}
        </BoxGrid>
      )}
    </Section>
  );
}

// ---- manager -----------------------------------------------------------------------

const EMPTY: GroupProgramInput = { name: '', season: 'summer', schedule: '', startsOn: '', endsOn: '', capacity: 12, status: 'open' };

/** Manager: the year's group programs, who signed up, and opening or closing signups. */
export function ManagerPrograms() {
  const theme = useTheme();
  const { data: programs, error: loadError } = useData(() => getPrograms());
  const { data: signups } = useData(() => getProgramSignups());
  const { data: swimmers } = useData(() => getSwimmers());
  const { data: families } = useData(() => getFamilies());
  const { busy, error, run } = useAction();
  const [roster, setRoster] = useState<string>();
  const [adding, setAdding] = useState(false);

  const swimmerName = (id: string) => swimmers?.find((s) => s.id === id)?.name ?? 'Swimmer';
  const parent = (id: string) => families?.find((f) => f.id === id)?.guardianName ?? '';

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
      <Section>
        {!programs && loadError ? (
          <LoadError what="Programs" error={loadError} />
        ) : !programs ? (
          <ThemedText type="small" themeColor="textSecondary">
            Loading…
          </ThemedText>
        ) : programs.length === 0 ? (
          <EmptyState title="No programs yet." />
        ) : (
          <BoxGrid min={300}>
            {(programs ?? []).map((p) => {
              const c = counts(p, signups ?? []);
              const list = (signups ?? []).filter((s) => s.programId === p.id && s.status !== 'cancelled');
              const { id, createdAt, ...rest } = p;
              return (
                <Box key={p.id}>
                  <ProgramFacts p={p} />
                  <Fact label="Signed up" value={`${c.enrolled} of ${p.capacity}${c.waitlisted ? `, ${c.waitlisted} waiting` : ''}`} />
                  <View style={{ flex: 1 }} />
                  {roster === p.id && (
                    <View style={[styles.swimmers, { borderTopColor: theme.backgroundSelected }]}>
                      {list.length === 0 ? (
                        <ThemedText type="small" themeColor="textSecondary">
                          Nobody yet.
                        </ThemedText>
                      ) : (
                        list.map((s) => (
                          <View key={s.id} style={styles.swimmerRow}>
                            <ThemedText type="small" style={{ flex: 1 }}>
                              {swimmerName(s.swimmerId)}
                              <ThemedText type="small" themeColor="textSecondary">{`  ${parent(s.familyId)}`}</ThemedText>
                            </ThemedText>
                            {s.status === 'waitlisted' && <Tag label="Waitlist" tone="waiting" />}
                          </View>
                        ))
                      )}
                    </View>
                  )}
                  <View style={styles.buttons}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title={roster === p.id ? 'Hide roster' : 'Roster'}
                        accessibilityLabel={`Roster for ${p.name}`}
                        onPress={() => setRoster(roster === p.id ? undefined : p.id)}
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
        <Field label="Name" value={p.name} placeholder="Summer group lessons, session 1" onChangeText={(name) => setP({ ...p, name })} />
        <ThemedText type="small">Season</ThemedText>
        <Segmented options={SEASONS} value={p.season} onChange={(season) => setP({ ...p, season })} />
        <Field label="When it meets" value={p.schedule} placeholder="Mon to Thu, 10:00 to 10:45 AM" onChangeText={(schedule) => setP({ ...p, schedule })} />
        <View style={styles.pair}>
          <View style={styles.half}>
            <Field label="First date" value={p.startsOn} placeholder="2027-06-21" onChangeText={(startsOn) => setP({ ...p, startsOn })} />
          </View>
          <View style={styles.half}>
            <Field label="Last date" value={p.endsOn} placeholder="2027-07-01" onChangeText={(endsOn) => setP({ ...p, endsOn })} />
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
            <Field label="Price ($, optional)" value={nums.price} keyboardType="decimal-pad" onChangeText={(price) => setNums({ ...nums, price })} />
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
                setDone(`Added ${input.name.trim()}. Families can sign up now.`);
                setP(EMPTY);
                setNums({ minAge: '', maxAge: '', capacity: '12', price: '' });
              }
            }}
          />
          <Button title={done ? 'Done' : 'Cancel'} variant="secondary" disabled={!!busy} onPress={onClose} />
        </View>
        {done && <ThemedText type="small">{done}</ThemedText>}
        <ErrorText>{error}</ErrorText>
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  action: { alignSelf: 'flex-start' },
  formButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  name: { flex: 1, fontSize: 17, lineHeight: 22 },
  swimmers: { borderTopWidth: BorderWidth, paddingTop: Spacing.two, marginTop: Spacing.two, gap: Spacing.two },
  swimmerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  buttons: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  pair: { flexDirection: 'row', gap: Spacing.three, flexWrap: 'wrap' },
  half: { flexGrow: 1, flexBasis: 160, gap: Spacing.one },
});
