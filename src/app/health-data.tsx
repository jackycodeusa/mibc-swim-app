import { ContactLink, Item, LegalPage, LegalSection, P } from '@/features/legal/legal-page';

/**
 * Consumer Health Data Privacy Policy. Washington's My Health My Data Act
 * (RCW 19.373) asks for this as its own page, linked from the home page,
 * because swimmer notes can hold health details (allergies, conditions).
 * A DRAFT for the club's lawyer to review.
 */
export default function HealthData() {
  return (
    <LegalPage title="Consumer Health Data Privacy Policy" updated="December 2026 (draft)">
      <P>
        This policy covers health information about your swimmers that you choose to give us in MIBC Swim. It adds to
        our Privacy Policy and is written for Washington’s My Health My Data Act.
      </P>

      <LegalSection title="What health information we collect">
        <Item>Only what a parent or guardian types into a swimmer’s notes: for example allergies, medical conditions, medications, or fears about water.</Item>
        <Item>The notes are optional. Lessons can be booked without them.</Item>
        <Item>We don’t collect location, biometric or other health data, and we don’t buy health data from anyone.</Item>
      </LegalSection>

      <LegalSection title="Why we collect it and how we use it">
        <Item>Only to keep your swimmer safe and teach them well: the instructor and managers can read it before and during lessons.</Item>
        <Item>We never sell it, use it for advertising, or share it for anyone else’s purposes.</Item>
      </LegalSection>

      <LegalSection title="Who can see it">
        <Item>Your swimmer’s instructor, and club managers.</Item>
        <Item>Supabase, which stores the app’s data for us under contract and can’t use it for anything else.</Item>
        <Item>Anyone the law requires us to share it with.</Item>
      </LegalSection>

      <LegalSection title="Your rights">
        <Item>See it, change it or remove it at any time: Account menu, then “Edit family and swimmers”.</Item>
        <Item>Take back your consent by clearing the notes, or delete your whole account from the Account menu (“Delete account”). Deleting removes the notes from the app right away; a locked copy is kept for 30 days only so a manager can restore your account if you ask, then erased.</Item>
        <Item>Ask which companies received it, or for a copy, by emailing <ContactLink subject="Health data request" />. We reply within 45 days, and you can appeal a decision by replying to our answer.</Item>
      </LegalSection>

      <LegalSection title="Contact">
        <P>
          Questions about this policy: <ContactLink subject="Health data question" />.
        </P>
      </LegalSection>
    </LegalPage>
  );
}
