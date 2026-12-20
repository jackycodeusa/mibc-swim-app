import { useLocalSearchParams } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen, Section } from '@/components/basics';
import { PressScale } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { Colors, font, Radius, Spacing, TintText } from '@/constants/theme';
import { getSwimmers, updateSwimmer } from '@/data/api';
import { useData } from '@/data/use-data';
import { useSession } from '@/features/auth/session';
import { LoadError } from '@/features/records/load-error';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { checkSwimmerAge, NAME_MAX, PRONOUNS_MAX, SWIMMER_AGES } from '@/features/setup/checks';
import { useTheme } from '@/hooks/use-theme';
import type { SwimLevel, Swimmer } from '@/types/booking';
import { goBack } from '@/features/navigation/go';

const LEVELS: SwimLevel[] = ['beginner', 'intermediate', 'advanced', 'swim-team'];

const PRONOUN_OPTIONS = ['he/him', 'she/her', 'they/them'] as const;
type PronounChoice = '' | (typeof PRONOUN_OPTIONS)[number] | 'other';

interface Form {
  name: string;
  /** '' means not chosen. 'other' shows the box for typing them. */
  pronounChoice: PronounChoice;
  otherPronouns: string;
  age: string;
  level: SwimLevel;
  experience: string;
  goals: string;
  notes: string;
}

type TextField = 'name' | 'otherPronouns' | 'age' | 'experience' | 'goals' | 'notes';
type Errors = Partial<Record<TextField, string>>;

function initialChoice(pronouns?: string): Pick<Form, 'pronounChoice' | 'otherPronouns'> {
  if (!pronouns) return { pronounChoice: '', otherPronouns: '' };
  const known = PRONOUN_OPTIONS.find((o) => o === pronouns);
  return known ? { pronounChoice: known, otherPronouns: '' } : { pronounChoice: 'other', otherPronouns: pronouns };
}

function pronounsToSave(form: Form): string | undefined {
  if (form.pronounChoice === 'other') return form.otherPronouns.trim() || undefined;
  return form.pronounChoice || undefined;
}

function check(form: Form): Errors {
  const errors: Errors = {};
  if (!form.name.trim()) errors.name = 'Enter your swimmer’s name.';
  else if (form.name.trim().length > NAME_MAX) errors.name = `Keep the name under ${NAME_MAX} characters.`;
  if (form.pronounChoice === 'other' && !form.otherPronouns.trim()) {
    errors.otherPronouns = 'Type your swimmer’s pronouns, or pick one from the list.';
  } else if (form.pronounChoice === 'other' && form.otherPronouns.trim().length > PRONOUNS_MAX) {
    errors.otherPronouns = `Keep pronouns under ${PRONOUNS_MAX} characters.`;
  }
  const age = /^\d+$/.test(form.age.trim()) ? Number(form.age.trim()) : Number.NaN;
  const ageProblem = checkSwimmerAge(age, form.name.trim() || 'your swimmer');
  if (ageProblem) errors.age = ageProblem;
  return errors;
}

/** Family edits their swimmer's details: the same ones as in setup (name, pronouns, age, level, experience, goals and notes). */
export default function StudentDetails() {
  const familyId = useSession()?.accountId ?? '';
  const { data: swimmers, error } = useData(() => getSwimmers({ familyId }), [familyId]);
  const { swimmerId } = useLocalSearchParams<{ swimmerId?: string }>();
  // Without an id, open the first swimmer. An id that isn't one of this family's swimmers
  // (an old link, or another family's) must not quietly open a different child.
  const swimmer = swimmerId ? swimmers?.find((s) => s.id === swimmerId) : swimmers?.[0];
  if (!swimmer) {
    return (
      <Screen>
        {!swimmers && error ? (
          <LoadError what="Your swimmer" error={error} />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            {swimmers ? 'This swimmer was not found.' : 'Loading…'}
          </ThemedText>
        )}
        {swimmers && <Button title="Back" variant="secondary" onPress={() => goBack('/family?section=swimmers')} />}
      </Screen>
    );
  }
  // Keyed by id so the boxes start fresh with this swimmer's saved details.
  return <StudentForm key={swimmer.id} swimmer={swimmer} />;
}

function StudentForm({ swimmer }: { swimmer: Swimmer }) {
  const theme = useTheme();
  const [form, setForm] = useState<Form>({
    name: swimmer.name,
    ...initialChoice(swimmer.pronouns),
    age: String(swimmer.age),
    level: swimmer.parentEstimatedLevel,
    experience: swimmer.experience,
    goals: swimmer.goals,
    notes: swimmer.notes ?? '',
  });
  const [saveError, setSaveError] = useState<string>();
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [pronounsOpen, setPronounsOpen] = useState(false);

  const set = (key: TextField, value: string) => {
    setForm({ ...form, [key]: value });
    if (errors[key]) setErrors({ ...errors, [key]: undefined });
  };
  const choosePronouns = (choice: PronounChoice) => {
    setForm({ ...form, pronounChoice: choice });
    setPronounsOpen(false);
  };

  async function save() {
    const found = check(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      await updateSwimmer(swimmer.id, {
        name: form.name.trim(),
        pronouns: pronounsToSave(form),
        age: Number(form.age),
        parentEstimatedLevel: form.level,
        experience: form.experience.trim(),
        goals: form.goals.trim(),
        notes: form.notes.trim(),
      });
      goBack('/family?section=swimmers');
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = [
    styles.input,
    { color: theme.text, borderColor: theme.inputBorder, backgroundColor: theme.background },
  ];
  const field = (key: TextField, title: string, props: Partial<ComponentProps<typeof TextInput>>) => (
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
        <ThemedText role="alert" type="small" style={styles.error}>
          {errors[key]}
        </ThemedText>
      )}
    </Section>
  );

  return (
    <Screen>
      <ThemedText themeColor="textSecondary">Instructors see these details.</ThemedText>
      {field('name', 'Name', { placeholder: 'First and last name', autoCapitalize: 'words', maxLength: NAME_MAX })}
      <Section title="Pronouns (optional)">
        <PressScale
          accessibilityRole="button"
          accessibilityLabel="Pronouns"
          accessibilityState={{ expanded: pronounsOpen }}
          aria-expanded={pronounsOpen}
          onPress={() => setPronounsOpen(!pronounsOpen)}
          style={[inputStyle, styles.dropdown]}>
          <ThemedText themeColor={form.pronounChoice ? 'text' : 'textSecondary'}>
            {form.pronounChoice === 'other' ? 'Other' : form.pronounChoice || 'Choose pronouns'}
          </ThemedText>
          <ThemedText themeColor="textSecondary">{pronounsOpen ? '▲' : '▼'}</ThemedText>
        </PressScale>
        {pronounsOpen && (
          <View style={[styles.options, { borderColor: theme.backgroundSelected }]}>
            {[...PRONOUN_OPTIONS, 'other' as const].map((option) => {
              const selected = form.pronounChoice === option;
              return (
                <PressScale
                  key={option}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  aria-pressed={selected}
                  scaleTo={0.99}
                  onPress={() => choosePronouns(option)}
                  style={({ pressed }) => [
                    styles.option,
                    { borderTopColor: theme.backgroundSelected },
                    (pressed || selected) && { backgroundColor: theme.backgroundElement },
                  ]}>
                  <ThemedText>{option === 'other' ? 'Other' : option}</ThemedText>
                  {selected && <ThemedText style={styles.check}>✓</ThemedText>}
                </PressScale>
              );
            })}
          </View>
        )}
      </Section>
      {form.pronounChoice === 'other' &&
        field('otherPronouns', 'Other pronouns', {
          placeholder: 'xe/xem',
          autoCapitalize: 'none',
          autoCorrect: false,
          autoFocus: true,
        })}
      {field('age', `Age (${SWIMMER_AGES.min} to ${SWIMMER_AGES.max})`, { placeholder: '6', keyboardType: 'number-pad', maxLength: 2 })}
      <Section title="Swim level (your best guess)">
        <Chips
          options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
          value={form.level}
          onChange={(level) => setForm({ ...form, level })}
        />
        {swimmer.assessedLevel && (
          <ThemedText type="small" themeColor="textSecondary">
            Your instructor assessed {swimmer.name.split(' ')[0]} as {LEVEL_LABEL[swimmer.assessedLevel]}. Lessons are matched to that.
          </ThemedText>
        )}
      </Section>
      {field('experience', 'Swimming experience (optional)', {
        placeholder: 'Lessons taken, strokes they know, comfort in deep water',
        multiline: true,
        maxLength: 500,
      })}
      {field('goals', 'Goals (optional)', {
        placeholder: 'Swim a width without a noodle',
        multiline: true,
        maxLength: 300,
      })}
      {field('notes', 'Notes for the instructor (optional)', {
        placeholder: 'Allergies, medical needs, fears, anything that helps',
        multiline: true,
        maxLength: 500,
      })}
      {saveError && (
        <ThemedText type="small" style={styles.error}>
          {saveError}
        </ThemedText>
      )}
      <Button title={saving ? 'Saving…' : 'Save details'} onPress={save} disabled={saving} />
      <Button title="Cancel" variant="secondary" onPress={() => goBack('/family?section=swimmers')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    fontSize: 16,
    ...font(500),
  },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  dropdown: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  options: { borderWidth: 1, borderRadius: Spacing.two, overflow: 'hidden' },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  check: { color: TintText },
  error: { color: Colors.light.danger },
});
