import { ContactLink, Item, LegalPage, LegalSection, P } from '@/features/legal/legal-page';

/** Terms of Use. A plain-language DRAFT for the club to review; open signed in or out. */
export default function Terms() {
  return (
    <LegalPage title="Terms of Use" updated="December 2026 (draft)">
      <P>
        These terms cover using MIBC Swim, the Mercer Island Beach Club’s app for swim lessons. By creating an account
        or booking a lesson you agree to them and to our Privacy Policy.
      </P>

      <LegalSection title="Your account">
        <Item>Accounts are for club members and staff. A family account must be opened by a parent or guardian who is 18 or older. Children don’t get their own accounts. Use your own membership number and keep your password private.</Item>
        <Item>A parent or guardian manages each child’s details and bookings, and is responsible for them being accurate, including anything an instructor should know for safety.</Item>
        <Item>Turn off “Remember me” on a shared computer.</Item>
      </LegalSection>

      <LegalSection title="Booking lessons">
        <Item>A booking is a request until the club confirms it. Times, instructors and levels can change; we’ll let you know in the app.</Item>
        <Item>Swimmers should arrive on time and follow pool rules and instructors’ directions.</Item>
      </LegalSection>

      <LegalSection title="Payments and refunds (to be confirmed by the club)">
        <P>Draft policy, to be confirmed by the club:</P>
        <Item>Lessons are paid by card through Stripe when booked, or charged to your club member account.</Item>
        <Item>Cancel at least 24 hours before a lesson for a full refund or credit. Later cancellations and no-shows may not be refunded.</Item>
        <Item>If the club cancels (weather, pool closure, instructor unavailable), you get a credit or a full refund.</Item>
        <Item>Refunds go back to the original payment method and can take 5 to 10 business days to appear.</Item>
      </LegalSection>

      <LegalSection title="Using the app fairly">
        <Item>Don’t try to see other families’ information, disrupt the service, or use it for anything unlawful.</Item>
        <Item>The club may suspend an account that breaks these terms or club rules.</Item>
      </LegalSection>

      <LegalSection title="The service">
        <P>
          We work to keep the app available and accurate, but it’s provided as is and may sometimes be unavailable. To the
          extent the law allows, the club isn’t liable for losses caused by the app being unavailable or by mistakes in
          information you or others enter. Nothing here limits rights you have under the law.
        </P>
      </LegalSection>

      <LegalSection title="Changes and ending your account">
        <P>
          We may update these terms; if a change matters, we’ll tell you in the app. You can delete your account
          at any time from the Account menu (“Delete account”). For 30 days a club manager can restore it if you ask;
          after that it’s erased.
        </P>
      </LegalSection>

      <LegalSection title="Contact">
        <P>
          Questions, refunds or account requests: <ContactLink subject="Terms question" />.
        </P>
      </LegalSection>
    </LegalPage>
  );
}
