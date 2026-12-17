import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { createInstructorAccount, type CreatedInstructorAccount } from '@/data/api';
import { looksLikeEmail } from '@/features/auth/email';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { ErrorText, Field } from '@/features/manager/field';
import { NAME_MAX, SWIMMER_AGES, YEARS_MAX } from '@/features/setup/checks';
import type { Gender, InstructorTier, SwimLevel } from '@/types/booking';

/** Back to the last screen, or the home screen when opened from a link with nothing to go back to. */
const goBack = () => (router.canGoBack() ? router.back() : router.replace('/manager'));

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'nonbinary', label: 'Nonbinary' },
  { value: 'unspecified', label: 'Prefer not to say' },
];
const LEVELS: SwimLevel[] = ['beginner', 'intermediate', 'advanced', 'swim-team'];
const BIO_MAX = 500;
/** A whole number as typed, or NaN. */
const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
const TIERS: { value: InstructorTier; label: string }[] = [
  { value: 'junior', label: 'Junior Instructor (blue slip, $40 / $25)' },
  { value: 'director', label: 'Aquatics Director (white slip, $50 / $32.50)' },
  { value: 'coordinator', label: 'Aquatics Coordinator (white slip, $50 / $32.50)' },
];

/** Manager adds an instructor account. The app gives back a member ID to sign in with. */
export default function AddInstructor() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [years, setYears] = useState('0');
  const [minAge, setMinAge] = useState(String(SWIMMER_AGES.min));
  const [maxAge, setMaxAge] = useState(String(SWIMMER_AGES.max));
  const [bio, setBio] = useState('');
  const [gender, setGender] = useState<Gender>('unspecified');
  const [levels, setLevels] = useState<SwimLevel[]>(['beginner']);
  const [tier, setTier] = useState<InstructorTier>('junior');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [created, setCreated] = useState<CreatedInstructorAccount>();

  const toggleLevel = (l: SwimLevel) =>
    setLevels((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]));

  async function save() {
    setError(undefined);
    const yearsNumber = whole(years);
    const lo = whole(minAge);
    const hi = whole(maxAge);
    if (!name.trim()) return setError('Enter the instructor’s name.');
    if (name.trim().length > NAME_MAX) return setError(`Keep the name under ${NAME_MAX} characters.`);
    if (email.trim() && !looksLikeEmail(email)) return setError('That email doesn’t look right. Check it, or leave it empty.');
    if (!(yearsNumber >= 0 && yearsNumber <= YEARS_MAX)) return setError(`Enter years teaching as a number from 0 to ${YEARS_MAX}.`);
    if (bio.trim().length > BIO_MAX) return setError(`Keep the bio under ${BIO_MAX} characters.`);
    if (!(lo >= SWIMMER_AGES.min && lo <= SWIMMER_AGES.max && hi >= SWIMMER_AGES.min && hi <= SWIMMER_AGES.max)) {
      return setError(`Enter the ages they teach, from ${SWIMMER_AGES.min} to ${SWIMMER_AGES.max}.`);
    }
    if (lo > hi) return setError('The youngest age has to be at most the oldest.');
    if (levels.length === 0) return setError('Pick at least one level they teach.');
    if (password.length < 8) return setError('The password needs at least 8 characters.');
    setBusy(true);
    try {
      setCreated(
        await createInstructorAccount({
          name: name.trim(),
          email: email.trim() || undefined,
          password,
          gender,
          bio: bio.trim(),
          levelsTaught: LEVELS.filter((l) => levels.includes(l)),
          preferredAges: { min: lo, max: hi },
          tier,
          yearsExperience: yearsNumber,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Screen>
        <Card>
          <ThemedText type="smallBold">{name.trim()} can sign in now</ThemedText>
          <ThemedText>Member ID: {created.memberId}</ThemedText>
          <ThemedText type="small">
            Give them this member ID and the password you set. They add their own details and weekly times when they first
            sign in.
          </ThemedText>
        </Card>
        {email.trim() && (
          <Button
            title={`Email ${email.trim()} their member ID`}
            variant="secondary"
            onPress={() =>
              Linking.openURL(
                `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent('Your MIBC swim lessons sign-in')}&body=${encodeURIComponent(
                  `Hi ${name.trim().replace(/^Coach\s+/i, '').split(/\s+/)[0]},\n\nYou can now sign in to the MIBC swim lessons app.\nMember ID: ${created.memberId}\nI'll give you your password in person.\n`,
                )}`,
              )
            }
          />
        )}
        <Button title="Done" onPress={goBack} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Section title="Instructor">
        <Field label="Name" value={name} onChangeText={setName} placeholder="First and last name" maxLength={NAME_MAX} autoCapitalize="words" />
        <Field
          label="Email (optional, to send them their sign-in)"
          value={email}
          onChangeText={setEmail}
          placeholder="name@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label={`Years teaching (0 to ${YEARS_MAX})`}
          value={years}
          onChangeText={setYears}
          keyboardType="number-pad"
          maxLength={2}
        />
        <Field
          label={`Short bio for families (up to ${BIO_MAX} characters)`}
          value={bio}
          onChangeText={setBio}
          multiline
          maxLength={BIO_MAX}
        />
      </Section>

      <Section title="Ages they teach" hint={`The club teaches ages ${SWIMMER_AGES.min} to ${SWIMMER_AGES.max}.`}>
        <Field label="Youngest" value={minAge} onChangeText={setMinAge} keyboardType="number-pad" maxLength={2} />
        <Field label="Oldest" value={maxAge} onChangeText={setMaxAge} keyboardType="number-pad" maxLength={2} />
      </Section>

      <Section title="Role and prices" hint="Sets which slip they fill out and their half-hour price.">
        {TIERS.map((t) => (
          <Button key={t.value} title={t.label} variant={t.value === tier ? 'primary' : 'secondary'} onPress={() => setTier(t.value)} />
        ))}
      </Section>

      <Section title="Gender">
        {GENDERS.map((g) => (
          <Button key={g.value} title={g.label} variant={g.value === gender ? 'primary' : 'secondary'} onPress={() => setGender(g.value)} />
        ))}
      </Section>

      <Section title="Levels they teach">
        {LEVELS.map((l) => (
          <Button
            key={l}
            title={LEVEL_LABEL[l]}
            variant={levels.includes(l) ? 'primary' : 'secondary'}
            onPress={() => toggleLevel(l)}
          />
        ))}
      </Section>

      <Section title="Sign-in">
        <Field
          label="Password (at least 8 characters)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
        />
      </Section>

      <ErrorText>{error}</ErrorText>
      <Button title={busy ? 'Adding…' : 'Add instructor'} disabled={busy} onPress={save} />
    </Screen>
  );
}
