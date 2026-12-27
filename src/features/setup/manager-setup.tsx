import { useState } from 'react';

import { Card } from '@/components/basics';
import { completeSetup, type SignedInAccount } from '@/data/api';
import { isPlaceholderName } from '@/data/test-accounts';
import { useSession } from '@/features/auth/session';
import { AvailabilityEditor } from '@/features/availability/availability-editor';
import { checkAvailability, describeAvailability } from '@/features/availability/availability';
import { Chips } from '@/features/lesson-records/chips';
import type { AvailabilityWindow, ManagerProfile } from '@/types/booking';

import { checkPhone, NAME_MAX } from './checks';
import { EmailVerify, useEmailVerified } from './email-verify';
import { Field, Labeled } from '@/features/manager/field';
import { PhotoPicker, ReviewLine, Wizard } from './wizard';

/**
 * A manager's first-time setup: their profile and photo, and whether they
 * also teach lessons. If they do, they add the times they can teach each week.
 */
export function ManagerSetup({
  profile,
  fallbackName,
  onDone,
}: {
  profile?: ManagerProfile;
  fallbackName: string;
  onDone: (account: SignedInAccount) => void;
}) {
  const [name, setName] = useState(profile?.name ?? (isPlaceholderName(fallbackName) ? '' : fallbackName));
  const [title, setTitle] = useState(profile?.title ?? '');
  const sessionEmail = useSession()?.email;
  const [email, setEmail] = useState(profile?.email ?? sessionEmail ?? '');
  const emailVerified = useEmailVerified(email);
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [teaches, setTeaches] = useState(profile?.teaches ?? false);
  const [availability, setAvailability] = useState<AvailabilityWindow[]>(profile?.availability ?? []);

  async function save() {
    const account = await completeSetup({ role: 'manager', name, title, email, phone, teaches, availability: teaches ? availability : [] });
    onDone(account);
  }

  return (
    <Wizard
      intro="Welcome. Set up your manager profile so instructors and families know who is reviewing their lessons."
      finishLabel="Finish"
      onFinish={save}
      steps={[
        {
          title: 'About you',
          hint: 'Instructors see this when you approve their lessons and pay.',
          check: () => {
            if (!name.trim()) return 'Enter your name.';
            if (name.trim().length > NAME_MAX) return `Keep the name under ${NAME_MAX} characters.`;
            if (!email.trim()) return 'Enter your work email.';
            if (!emailVerified) return 'Verify your email: tap Send code, then enter the code from the email.';
            return checkPhone(phone);
          },
          content: (
            <>
              <Field label="Your name" value={name} onChangeText={setName} placeholder="First and last name" autoCapitalize="words" autoComplete="name" maxLength={NAME_MAX} />
              <Field label="Job title" value={title} onChangeText={setTitle} placeholder="Aquatics Director" autoCapitalize="words" />
              <EmailVerify label="Work email" email={email} onChangeEmail={setEmail} />
              <Field label="Work phone (optional)" value={phone} onChangeText={setPhone} placeholder="206-555-0100" keyboardType="phone-pad" autoComplete="tel" maxLength={25} />
              <PhotoPicker hint="Optional." />
            </>
          ),
        },
        {
          title: 'Do you teach lessons too?',
          hint: 'If you do, add the times you can usually teach each week.',
          check: () => {
            if (!teaches) return undefined;
            if (availability.length === 0) return 'Turn on at least one day you can teach, or choose “No, I only manage”.';
            return checkAvailability(availability);
          },
          content: (
            <>
              <Labeled label="I teach lessons">
                <Chips
                  options={[
                    { value: 'yes', label: 'Yes, I teach too' },
                    { value: 'no', label: 'No, I only manage' },
                  ]}
                  value={teaches ? 'yes' : 'no'}
                  onChange={(v) => setTeaches(v === 'yes')}
                />
              </Labeled>
              {teaches && <AvailabilityEditor value={availability} onChange={setAvailability} />}
            </>
          ),
        },
        {
          title: 'Check and save',
          hint: 'You can change any of this later from the profile menu.',
          content: (
            <Card>
              <ReviewLine label="Name" value={name} />
              <ReviewLine label="Title" value={title} />
              <ReviewLine label="Email" value={`${email} (verified)`} />
              <ReviewLine label="Phone" value={phone} />
              <ReviewLine label="Teaches" value={teaches ? 'Yes' : 'No'} />
              {teaches && <ReviewLine label="Availability" value={describeAvailability(availability).join('\n')} />}
            </Card>
          ),
        },
      ]}
    />
  );
}
