import { useState } from 'react';

import { Card } from '@/components/basics';
import { ThemedText } from '@/components/themed-text';
import { completeSetup, type SignedInAccount } from '@/data/api';
import { isPlaceholderName } from '@/data/test-accounts';
import { useSession } from '@/features/auth/session';
import { AvailabilityEditor } from '@/features/availability/availability-editor';
import { checkAvailability, describeAvailability } from '@/features/availability/availability';
import { LEVEL_LABEL } from '@/features/calendar/events';
import { Chips } from '@/features/lesson-records/chips';
import type { AvailabilityWindow, Gender, Instructor, SwimLevel } from '@/types/booking';

import { NAME_MAX, SWIMMER_AGES, YEARS_MAX } from './checks';
import { EmailVerify, useEmailVerified } from './email-verify';
import { Labelled, PhotoPicker, ReviewLine, TextBox, wholeNumber, Wizard } from './wizard';

const LEVELS: SwimLevel[] = ['beginner', 'intermediate', 'advanced', 'swim-team'];
const GENDERS: { value: Gender; label: string }[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'nonbinary', label: 'Nonbinary' },
  { value: 'unspecified', label: 'Prefer not to say' },
];

function checkAges(min: string, max: string) {
  const lo = wholeNumber(min);
  const hi = wholeNumber(max);
  if (!(lo >= SWIMMER_AGES.min && lo <= SWIMMER_AGES.max) || !(hi >= SWIMMER_AGES.min && hi <= SWIMMER_AGES.max)) {
    return `Enter the youngest and oldest ages you like to teach. The club teaches swimmers aged ${SWIMMER_AGES.min} to ${SWIMMER_AGES.max}.`;
  }
  if (lo > hi) return 'The youngest age has to be at most the oldest.';
  return undefined;
}

/**
 * An instructor's first-time setup: about you and a photo, who you teach
 * (ages and levels), then the times you can teach each week.
 */
export function InstructorSetup({ instructor, onDone }: { instructor: Instructor; onDone: (account: SignedInAccount) => void }) {
  const [name, setName] = useState(isPlaceholderName(instructor.name) ? '' : instructor.name);
  const [email, setEmail] = useState(useSession()?.email ?? '');
  const emailVerified = useEmailVerified(email);
  const [gender, setGender] = useState<Gender>(instructor.gender);
  const [years, setYears] = useState(String(instructor.yearsExperience));
  const [bio, setBio] = useState(instructor.bio);
  const [minAge, setMinAge] = useState(String(instructor.preferredAges.min));
  const [maxAge, setMaxAge] = useState(String(instructor.preferredAges.max));
  const [levels, setLevels] = useState<SwimLevel[]>(instructor.levelsTaught);
  const [availability, setAvailability] = useState<AvailabilityWindow[]>(instructor.availability ?? []);

  const toggleLevel = (l: SwimLevel) => setLevels((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]));

  async function save() {
    const account = await completeSetup({
      role: 'instructor',
      name,
      email,
      gender,
      yearsExperience: wholeNumber(years) || 0,
      bio,
      preferredAges: { min: wholeNumber(minAge), max: wholeNumber(maxAge) },
      levelsTaught: LEVELS.filter((l) => levels.includes(l)),
      availability,
    });
    onDone(account);
  }

  return (
    <Wizard
      intro="Welcome to the MIBC swim team of instructors. Families see your profile when they pick an instructor, and the managers use your ages, levels and availability to match swimmers with you."
      finishLabel="Save and continue"
      onFinish={save}
      steps={[
        {
          title: 'About you',
          hint: 'Families see this on your profile.',
          check: () => {
            if (!name.trim()) return 'Enter your name.';
            if (name.trim().length > NAME_MAX) return `Keep the name under ${NAME_MAX} characters.`;
            if (!email.trim()) return 'Enter your email.';
            if (!emailVerified) return 'Verify your email: tap Send code, then enter the code from the email.';
            const yearsNumber = wholeNumber(years);
            if (!(yearsNumber >= 0 && yearsNumber <= YEARS_MAX)) return `Enter your years of teaching as a number from 0 to ${YEARS_MAX}.`;
            if (bio.trim().length < 20) return 'Write a sentence or two about how you teach (at least 20 characters).';
            return undefined;
          },
          content: (
            <>
              <TextBox label="Name families see" value={name} onChangeText={setName} placeholder="Coach First Last" autoCapitalize="words" maxLength={NAME_MAX} />
              <EmailVerify label="Email (managers use it to reach you)" email={email} onChangeEmail={setEmail} />
              <PhotoPicker hint="A friendly face helps swimmers feel at ease." />
              <TextBox
                label="Short bio"
                value={bio}
                onChangeText={setBio}
                placeholder="Loves helping nervous swimmers get comfortable in deep water."
                multiline
                maxLength={400}
              />
              <TextBox label={`Years teaching swimming (0 to ${YEARS_MAX})`} value={years} onChangeText={setYears} keyboardType="number-pad" maxLength={2} />
              <Labelled label="Gender (some families ask for one)">
                <Chips options={GENDERS} value={gender} onChange={setGender} />
              </Labelled>
            </>
          ),
        },
        {
          title: 'Who you teach',
          hint: 'Swimmers are matched to you by age and level.',
          check: () => checkAges(minAge, maxAge) ?? (levels.length ? undefined : 'Pick at least one level you teach.'),
          content: (
            <>
              <Labelled label="Levels you teach (pick all that apply)">
                <Chips options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))} values={levels} onChange={toggleLevel} />
              </Labelled>
              <TextBox label="Youngest age" value={minAge} onChangeText={setMinAge} keyboardType="number-pad" maxLength={2} />
              <TextBox label="Oldest age" value={maxAge} onChangeText={setMaxAge} keyboardType="number-pad" maxLength={2} />
            </>
          ),
        },
        {
          title: 'When you can teach',
          hint: 'Turn on each day you can usually teach, and set the hours. Managers use this to offer you weekly lessons. You still open the exact slots yourself.',
          check: () =>
            availability.length === 0 ? 'Turn on at least one day you can teach.' : checkAvailability(availability),
          content: <AvailabilityEditor value={availability} onChange={setAvailability} />,
        },
        {
          title: 'Check and save',
          hint: 'You can change any of this later from the profile menu.',
          content: (
            <Card>
              <ReviewLine label="Name" value={name} />
              <ReviewLine label="Email" value={`${email} (verified)`} />
              <ReviewLine label="Bio" value={bio} />
              <ReviewLine label="Years teaching" value={years} />
              <ReviewLine label="Gender" value={GENDERS.find((g) => g.value === gender)?.label} />
              <ReviewLine label="Levels" value={LEVELS.filter((l) => levels.includes(l)).map((l) => LEVEL_LABEL[l]).join(', ')} />
              <ReviewLine label="Ages" value={`${minAge} to ${maxAge}`} />
              <ReviewLine label="Availability" value={describeAvailability(availability).join('\n')} />
              {availability.length === 0 && (
                <ThemedText type="small" themeColor="textSecondary">
                  No times yet.
                </ThemedText>
              )}
            </Card>
          ),
        },
      ]}
    />
  );
}
