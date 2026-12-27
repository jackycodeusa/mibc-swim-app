import { type Href, Link } from 'expo-router';

import { ContactLink, Item, LegalPage, LegalSection, P } from '@/features/legal/legal-page';
import { useTheme } from '@/hooks/use-theme';

/** Privacy Policy. Plain language; shows a draft notice until POLICIES_APPROVED. Open signed in or out. */
export default function Privacy() {
  const theme = useTheme();
  return (
    <LegalPage title="Privacy Policy">
      <P>
        MIBC Swim is the Mercer Island Beach Club’s app for booking swim lessons. This page explains what we collect,
        why, who helps us run the service, and how you can see, fix or delete your information.
      </P>

      <LegalSection title="What we collect">
        <Item>Parent or guardian details: name, club membership number, email, phone number, and the password you choose.</Item>
        <Item>Your children’s details that you enter: first and last name, age, swimming level, pronouns if you add them, an optional photo, and notes you choose to share with instructors (for example allergies or how they feel about water). Health details are also covered by our{' '}
          <Link href={'/health-data' as Href} style={{ color: theme.link, textDecorationLine: 'underline' }}>
            Consumer Health Data Privacy Policy
          </Link>
          .</Item>
        <Item>Lessons: what you booked, attendance, the lesson slips instructors write, and what you sign.</Item>
        <Item>Payments: the amount, status and a reference from our payment provider. We never see or store your full card number.</Item>
        <Item>For staff: name, contact details, availability, lessons taught and pay vouchers.</Item>
        <Item>Basic technical information needed to keep you signed in on this device, if you choose “Remember me”.</Item>
      </LegalSection>

      <LegalSection title="Why we use it">
        <Item>To book, schedule and run lessons, and to match swimmers with the right instructor and level.</Item>
        <Item>To keep you and instructors informed: confirmations, changes, reminders and lesson notes.</Item>
        <Item>To take payment or add lessons to your member account, and to pay instructors.</Item>
        <Item>To keep children safe in and around the water (for example notes about health or comfort).</Item>
        <Item>We do not sell your information or use it for advertising.</Item>
      </LegalSection>

      <LegalSection title="Who we share it with">
        <P>Only the services that help us run the app, and only what each needs:</P>
        <Item>Supabase: hosts the app’s database and sign-in.</Item>
        <Item>Stripe: handles card payments for lessons.</Item>
        <Item>Google (Calendar and Sheets): lesson times on the club’s calendar and the club’s records spreadsheet.</Item>
        <Item>Resend: sends the app’s emails.</Item>
        <P>Each of these services must protect your information at least as well as this policy does, and may use it only to provide its service to us.</P>
        <Item>Club staff and instructors see what they need to teach and manage lessons. We may also share information if the law requires it.</Item>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <P>
          We keep account and lesson information while your family is a club member. When your family leaves the
          club, we delete your account, your children’s details and their lesson notes. Payment records are kept
          without names for as long as tax law requires. When you delete your account yourself, your details
          disappear from the app right away. We keep a locked copy for 30 days, which only a club manager can use,
          and only to restore your account if you ask; after 30 days we erase it (and from our backups a week later),
          unless we must keep something by law. You can ask us to erase it sooner.
        </P>
      </LegalSection>

      <LegalSection title="Children’s information">
        <P>
          Children don’t make accounts. A parent or guardian enters and manages their children’s details, and can change
          or remove them at any time. We collect only what helps us teach safely. In the United States, the Children’s
          Online Privacy Protection Act (COPPA) protects children under 13; because a parent provides this information
          and controls it, the parent’s account is where consent and requests happen.
        </P>
      </LegalSection>

      <LegalSection title="Your choices and requests">
        <P>
          You can see and edit most of your details in the app (Account menu, then “Edit family and swimmers”). To get a
          copy of your information, correct something you can’t edit, or delete your account and your children’s
          information, <ContactLink subject="Privacy request" />. We’ll reply within 30 days. You can also delete
          your account yourself at any time: Account menu, then Settings, then “Delete my account”. That removes your
          sign-in and your family’s personal details from the app right away (a locked copy is kept for 30 days in case
          you want your account back, then erased); paid lesson and billing records are kept without names, as the law
          requires.
        </P>
      </LegalSection>

      <LegalSection title="Security">
        <P>
          Information is encrypted in transit (HTTPS) and at rest in our database. Access is enforced by the database
          itself, by role: families see only their own information, instructors see contact details only for families
          they teach, and managers see what they need to run the program. Passwords are stored only as one-way hashes,
          and we never receive full card numbers. If a breach ever affects your information, we’ll tell you as the law
          requires.
        </P>
      </LegalSection>

      <LegalSection title="Contact">
        <P>
          Questions about privacy: <ContactLink subject="Privacy question" />. If we change this policy in a meaningful
          way, we’ll tell you in the app.
        </P>
      </LegalSection>
    </LegalPage>
  );
}
