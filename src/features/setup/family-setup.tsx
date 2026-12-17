import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { completeSetup, type SignedInAccount, type SwimmerSetup } from '@/data/api';
import { isPlaceholderName } from '@/data/test-accounts';
import { useSession } from '@/features/auth/session';
import { AvailabilityEditor } from '@/features/availability/availability-editor';
import { checkAvailability, describeAvailability } from '@/features/availability/availability';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import { useTheme } from '@/hooks/use-theme';
import type { AvailabilityWindow, Family, SwimLevel, Swimmer } from '@/types/booking';

import { checkPhone, checkSwimmerAge, NAME_MAX, PRONOUNS_MAX, SWIMMER_AGES } from './checks';
import { EmailVerify, useEmailVerified } from './email-verify';
import { Labelled, PhotoPicker, ReviewLine, TextBox, wholeNumber, Wizard } from './wizard';

const LEVELS: SwimLevel[] = ['beginner', 'intermediate', 'advanced', 'swim-team'];
const LEVEL_HINT: Record<SwimLevel, string> = {
  beginner: 'New to swimming, or still uses a noodle or float.',
  intermediate: 'Swims a width on their own, learning strokes.',
  advanced: 'Swims laps with freestyle and backstroke.',
  'swim-team': 'Working on race skills and swim-team tryouts.',
};
const PRONOUNS = ['he/him', 'she/her', 'they/them'] as const;

/** A swimmer while it's being filled in (age kept as typed). */
interface SwimmerDraft extends Omit<SwimmerSetup, 'age'> {
  key: string;
  age: string;
}

let draftCounter = 0;
const blankSwimmer = (): SwimmerDraft => ({
  key: `new-${(draftCounter += 1)}`,
  name: '',
  pronouns: '',
  age: '',
  parentEstimatedLevel: 'beginner',
  experience: '',
  goals: '',
  notes: '',
});

const fromSwimmer = (s: Swimmer): SwimmerDraft => ({
  key: s.id,
  id: s.id,
  name: s.name,
  pronouns: s.pronouns ?? '',
  age: String(s.age),
  parentEstimatedLevel: s.parentEstimatedLevel,
  experience: s.experience,
  goals: s.goals,
  notes: s.notes ?? '',
});

function checkSwimmers(swimmers: SwimmerDraft[]) {
  if (swimmers.length === 0) return 'Add at least one swimmer.';
  for (const [i, s] of swimmers.entries()) {
    const who = s.name.trim() || `Swimmer ${i + 1}`;
    if (!s.name.trim()) return `Enter a name for swimmer ${i + 1}.`;
    if (s.name.trim().length > NAME_MAX) return `Keep ${who}’s name under ${NAME_MAX} characters.`;
    const problem = checkSwimmerAge(wholeNumber(s.age), who);
    if (problem) return problem;
  }
  return undefined;
}

/**
 * A family's first-time setup: the parent's details, then each swimmer
 * (name, age, swim level, experience, goals and notes for the instructor).
 */
export function FamilySetup({ family, swimmers, onDone }: { family: Family; swimmers: Swimmer[]; onDone: (account: SignedInAccount) => void }) {
  const [guardianName, setGuardianName] = useState(isPlaceholderName(family.guardianName) ? '' : family.guardianName);
  const [email, setEmail] = useState(family.email);
  const emailVerified = useEmailVerified(email);
  const [phone, setPhone] = useState(family.phone);
  // The membership number comes from the club's member list, and lessons are
  // billed to it, so a family can't change it here (complete_setup keeps the
  // one on the account). It is only shown.
  const memberId = family.memberId.trim();
  const signedUpWith = useSession()?.memberId?.toUpperCase() === family.memberId.toUpperCase();
  const [times, setTimes] = useState<AvailabilityWindow[]>(family.preferredTimes ?? []);
  const [drafts, setDrafts] = useState<SwimmerDraft[]>(() =>
    swimmers.length ? swimmers.map(fromSwimmer) : [blankSwimmer()],
  );

  const edit = (key: string, patch: Partial<SwimmerDraft>) =>
    setDrafts((cur) => cur.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  async function save() {
    const account = await completeSetup({
      role: 'family',
      guardianName,
      email,
      phone,
      memberId,
      swimmers: drafts.map(({ key: _key, age, ...rest }) => ({ ...rest, age: wholeNumber(age) })),
      preferredTimes: times,
    });
    onDone(account);
  }

  return (
    <Wizard
      intro="Welcome to MIBC swim lessons. A few details about you and your swimmers help the club match each swimmer with the right instructor. It takes about two minutes."
      finishLabel="Save and continue"
      onFinish={save}
      steps={[
        {
          title: 'About you',
          hint: 'The parent or guardian the club contacts about lessons.',
          check: () => {
            if (!guardianName.trim()) return 'Enter your name.';
            if (guardianName.trim().length > NAME_MAX) return `Keep the name under ${NAME_MAX} characters.`;
            if (!email.trim()) return 'Enter your email.';
            if (!emailVerified) return 'Verify your email: tap Send code, then enter the code from the email.';
            const phoneProblem = checkPhone(phone, true);
            if (phoneProblem) return phoneProblem;
            return undefined;
          },
          content: (
            <>
              <TextBox label="Your name" value={guardianName} onChangeText={setGuardianName} placeholder="First and last name" autoCapitalize="words" maxLength={NAME_MAX} />
              <EmailVerify label="Email" email={email} onChangeEmail={setEmail} />
              <TextBox label="Phone" value={phone} onChangeText={setPhone} placeholder="206-555-0100" keyboardType="phone-pad" maxLength={25} />
              {memberId ? (
                <TextBox
                  label="Club membership number"
                  value={memberId}
                  editable={false}
                  hint={
                    signedUpWith
                      ? 'You signed up with this number, and lessons you charge to your member account go on it.'
                      : 'Lessons you charge to your member account go on this number. To change it, ask the front desk.'
                  }
                />
              ) : (
                <View style={styles.noMemberId}>
                  <ThemedText type="smallBold">Club membership number</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Your account doesn’t have a club membership number yet. Please contact the club front desk so they can add
                    it. Until then you can’t charge lessons to your member account.
                  </ThemedText>
                </View>
              )}
              <PhotoPicker hint="Helps your instructor recognize you at the pool." />
            </>
          ),
        },
        {
          title: drafts.length > 1 ? 'Your swimmers' : 'Your swimmer',
          hint: 'Add each child who will take lessons. Instructors see these details.',
          check: () => checkSwimmers(drafts),
          content: (
            <>
              {drafts.map((d, i) => (
                <SwimmerCard
                  key={d.key}
                  index={i}
                  draft={d}
                  onChange={(patch) => edit(d.key, patch)}
                  onRemove={!d.id && drafts.length > 1 ? () => setDrafts((cur) => cur.filter((x) => x.key !== d.key)) : undefined}
                />
              ))}
              <ThemedText type="linkPrimary" accessibilityRole="button" onPress={() => setDrafts((cur) => [...cur, blankSwimmer()])}>
                + Add another swimmer
              </ThemedText>
            </>
          ),
        },
        {
          title: 'When can you swim?',
          hint: 'Turn on each day that usually works for lessons and set the hours. Instructors free at these times show at the top of your list; the rest are grayed out.',
          check: () => (times.length === 0 ? 'Turn on at least one day that works for lessons.' : checkAvailability(times)),
          content: <AvailabilityEditor value={times} onChange={setTimes} />,
        },
        {
          title: 'Check and save',
          hint: 'You can change any of this later from the profile menu.',
          content: (
            <>
              <Card>
                <ThemedText type="smallBold">You</ThemedText>
                <ReviewLine label="Name" value={guardianName} />
                <ReviewLine label="Email" value={`${email} (verified)`} />
                <ReviewLine label="Phone" value={phone} />
                <ReviewLine label="Membership no." value={memberId || 'None yet: contact the club'} />
                <ReviewLine label="Lesson times" value={describeAvailability(times).join('\n')} />
              </Card>
              {drafts.map((d) => (
                <Card key={d.key}>
                  <ThemedText type="smallBold">{d.name || 'Swimmer'}</ThemedText>
                  <ReviewLine label="Age" value={d.age} />
                  <ReviewLine label="Pronouns" value={d.pronouns} />
                  <ReviewLine label="Swim level" value={LEVEL_LABEL[d.parentEstimatedLevel]} />
                  <ReviewLine label="Experience" value={d.experience} />
                  <ReviewLine label="Goals" value={d.goals} />
                  <ReviewLine label="Notes" value={d.notes} />
                </Card>
              ))}
            </>
          ),
        },
      ]}
    />
  );
}

function SwimmerCard({
  index,
  draft,
  onChange,
  onRemove,
}: {
  index: number;
  draft: SwimmerDraft;
  onChange: (patch: Partial<SwimmerDraft>) => void;
  onRemove?: () => void;
}) {
  const theme = useTheme();
  const known = PRONOUNS.find((p) => p === draft.pronouns);
  const [otherPronouns, setOtherPronouns] = useState(!!draft.pronouns && !known);
  const pronounChoice = otherPronouns ? 'other' : (known ?? '');

  return (
    <Card>
      <View style={styles.cardHead}>
        <ThemedText type="smallBold">{draft.name.trim() || `Swimmer ${index + 1}`}</ThemedText>
        {onRemove && (
          <ThemedText type="small" style={{ color: theme.danger }} accessibilityRole="button" onPress={onRemove}>
            Remove
          </ThemedText>
        )}
      </View>
      <View style={styles.fields}>
        <TextBox label="Name" value={draft.name} onChangeText={(name) => onChange({ name })} placeholder="First and last name" autoCapitalize="words" maxLength={NAME_MAX} />
        <TextBox
          label="Age"
          value={draft.age}
          onChangeText={(age) => onChange({ age })}
          placeholder="6"
          keyboardType="number-pad"
          maxLength={2}
          hint={`Lessons are for swimmers aged ${SWIMMER_AGES.min} to ${SWIMMER_AGES.max}.`}
        />
        <Labelled label="Pronouns (optional)">
          <Chips
            options={[...PRONOUNS.map((p) => ({ value: p as string, label: p })), { value: 'other', label: 'Other' }]}
            value={pronounChoice}
            onChange={(choice) => {
              if (choice === 'other') {
                setOtherPronouns(true);
                onChange({ pronouns: '' });
              } else {
                setOtherPronouns(false);
                onChange({ pronouns: choice === draft.pronouns ? '' : choice });
              }
            }}
          />
        </Labelled>
        {otherPronouns && (
          <TextBox label="Other pronouns" value={draft.pronouns} onChangeText={(pronouns) => onChange({ pronouns })} placeholder="xe/xem" autoCapitalize="none" maxLength={PRONOUNS_MAX} />
        )}
        <Labelled label="Swim level (your best guess)">
          <Chips
            options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
            value={draft.parentEstimatedLevel}
            onChange={(parentEstimatedLevel) => onChange({ parentEstimatedLevel })}
          />
          <ThemedText type="small" themeColor="textSecondary">
            {LEVEL_HINT[draft.parentEstimatedLevel]} The instructor checks it at the first lesson.
          </ThemedText>
        </Labelled>
        <TextBox
          label="Swimming experience (optional)"
          value={draft.experience}
          onChangeText={(experience) => onChange({ experience })}
          placeholder="Lessons taken, strokes they know, comfort in deep water"
          multiline
          maxLength={500}
        />
        <TextBox
          label="Goals (optional)"
          value={draft.goals}
          onChangeText={(goals) => onChange({ goals })}
          placeholder="swim a width without a noodle"
          multiline
          maxLength={300}
        />
        <TextBox
          label="Notes for the instructor (optional)"
          value={draft.notes}
          onChangeText={(notes) => onChange({ notes })}
          placeholder="Allergies, medical needs, fears, anything that helps"
          multiline
          maxLength={500}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fields: { gap: Spacing.three, marginTop: Spacing.two },
  noMemberId: { gap: Spacing.one },
});
