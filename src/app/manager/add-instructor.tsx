import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { createInstructorAccount, type CreatedInstructorAccount } from '@/data/api';
import { ErrorText, Field } from '@/features/manager/field';
import type { Gender, InstructorTier, SwimLevel } from '@/types/booking';

const GENDERS: Gender[] = ['female', 'male', 'nonbinary', 'unspecified'];
const LEVELS: SwimLevel[] = ['beginner', 'intermediate', 'advanced', 'swim-team'];
const TIERS: { value: InstructorTier; label: string }[] = [
  { value: 'junior', label: 'Junior Instructor (blue slip, $40 / $25)' },
  { value: 'director', label: 'Aquatics Director (white slip, $50 / $32.50)' },
  { value: 'coordinator', label: 'Aquatics Coordinator (white slip, $50 / $32.50)' },
];

/** Manager adds an instructor account. The app gives back a member ID to sign in with. */
export default function AddInstructor() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [years, setYears] = useState('0');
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
    if (!name.trim()) return setError('Enter the instructor’s name.');
    if (password.length < 8) return setError('The password needs at least 8 characters.');
    if (levels.length === 0) return setError('Pick at least one level they teach.');
    setBusy(true);
    try {
      setCreated(
        await createInstructorAccount({
          name,
          password,
          gender,
          bio,
          levelsTaught: levels,
          tier,
          yearsExperience: Math.max(0, Number.parseInt(years, 10) || 0),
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
          <ThemedText type="small">Give them this member ID and the password you set.</ThemedText>
        </Card>
        <Button title="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Section title="Instructor">
        <Field label="Name" value={name} onChangeText={setName} placeholder="Coach First Last" />
        <Field
          label="Years teaching"
          value={years}
          onChangeText={setYears}
          keyboardType="number-pad"
        />
        <Field label="Short bio for families" value={bio} onChangeText={setBio} multiline />
      </Section>

      <Section title="Role and prices" hint="Sets which slip they fill out and the half-hour price per person (private / semi-private).">
        {TIERS.map((t) => (
          <Button key={t.value} title={t.label} variant={t.value === tier ? 'primary' : 'secondary'} onPress={() => setTier(t.value)} />
        ))}
      </Section>

      <Section title="Gender">
        {GENDERS.map((g) => (
          <Button key={g} title={g} variant={g === gender ? 'primary' : 'secondary'} onPress={() => setGender(g)} />
        ))}
      </Section>

      <Section title="Levels they teach">
        {LEVELS.map((l) => (
          <Button
            key={l}
            title={l}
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
