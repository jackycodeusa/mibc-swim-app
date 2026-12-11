import { router } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { Button, Screen, Section } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getSwimmers, updateSwimmer } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import type { Swimmer } from '@/types/booking';

interface Form {
  name: string;
  pronouns: string;
  age: string;
  experience: string;
}

type Errors = Partial<Record<keyof Form, string>>;

function check(form: Form): Errors {
  const errors: Errors = {};
  if (!form.name.trim()) errors.name = "Enter your student's name.";
  const age = Number(form.age);
  if (!/^\d+$/.test(form.age.trim()) || age < 1 || age > 99) errors.age = 'Enter an age from 1 to 99.';
  return errors;
}

/** Family edits their student's name, pronouns, age and swimming experience. */
export default function StudentDetails() {
  const familyId = useSession()?.accountId ?? '';
  const { data: swimmers } = useData(() => getSwimmers({ familyId }), [familyId]);
  const swimmer = swimmers?.[0];
  if (!swimmer) {
    return (
      <Screen>
        <ThemedText>Loading…</ThemedText>
      </Screen>
    );
  }
  // Keyed by id so the boxes start fresh with this student's saved details.
  return <StudentForm key={swimmer.id} swimmer={swimmer} />;
}

function StudentForm({ swimmer }: { swimmer: Swimmer }) {
  const theme = useTheme();
  const [form, setForm] = useState<Form>({
    name: swimmer.name,
    pronouns: swimmer.pronouns ?? '',
    age: String(swimmer.age),
    experience: swimmer.experience,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const set = (key: keyof Form, value: string) => setForm({ ...form, [key]: value });

  async function save() {
    const found = check(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await updateSwimmer(swimmer.id, {
        name: form.name.trim(),
        pronouns: form.pronouns.trim() || undefined,
        age: Number(form.age),
        experience: form.experience.trim(),
      });
      router.back();
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = [styles.input, { color: theme.text, borderColor: theme.backgroundSelected }];
  const field = (key: keyof Form, title: string, props: Partial<ComponentProps<typeof TextInput>>) => (
    <Section title={title}>
      <TextInput
        style={[inputStyle, props.multiline && styles.multiline]}
        value={form[key]}
        onChangeText={(t) => set(key, t)}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={title}
        {...props}
      />
      {errors[key] && (
        <ThemedText type="small" style={styles.error}>
          {errors[key]}
        </ThemedText>
      )}
    </Section>
  );

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">
        These details help the club match your student with the right instructor.
      </ThemedText>
      {field('name', 'Name', { placeholder: 'First and last name', autoCapitalize: 'words' })}
      {field('pronouns', 'Pronouns (optional)', {
        placeholder: 'she/her, he/him, they/them',
        autoCapitalize: 'none',
        autoCorrect: false,
      })}
      {field('age', 'Age', { placeholder: '6', keyboardType: 'number-pad', maxLength: 2 })}
      {field('experience', 'Swimming experience', {
        placeholder: 'Lessons taken, strokes they know, comfort in deep water',
        multiline: true,
        maxLength: 500,
      })}
      <Button title={saving ? 'Saving…' : 'Save details'} onPress={save} disabled={saving} />
      <Button title="Cancel" variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 16,
  },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  error: { color: '#D93025' },
});
