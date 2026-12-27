import { ContactLink, Item, LegalPage, LegalSection, P } from '@/features/legal/legal-page';

/** Accessibility statement. Shows the same draft notice as the policies until POLICIES_APPROVED. Open signed in or out. */
export default function Accessibility() {
  return (
    <LegalPage title="Accessibility">
      <P>
        The Mercer Island Beach Club wants everyone to be able to book and follow swim lessons, including people with
        disabilities.
      </P>

      <LegalSection title="What we aim for">
        <P>
          We build and test MIBC Swim against the Web Content Accessibility Guidelines (WCAG) 2.1, Level AA. We keep
          checking as the app changes.
        </P>
      </LegalSection>

      <LegalSection title="What the app supports">
        <Item>Everything can be done with a keyboard, and what you’re on is outlined.</Item>
        <Item>Pages, buttons and forms have names that screen readers can read out.</Item>
        <Item>Text stands out from its background in light and dark mode, and pages still work when zoomed in.</Item>
        <Item>Animations follow your device’s reduced motion setting.</Item>
        <Item>Lesson slips can be signed by typing your name instead of drawing.</Item>
      </LegalSection>

      <LegalSection title="Other companies’ pages">
        <P>
          Card payments open on Stripe’s website, which the club doesn’t control. If you can’t use it, the club can help
          you book and pay another way.
        </P>
      </LegalSection>

      <LegalSection title="Tell us about a problem">
        <P>
          If something is hard to use, or you’d like help booking a lesson, <ContactLink subject="Accessibility help" />.
          Tell us the page and what you were trying to do.
        </P>
      </LegalSection>
    </LegalPage>
  );
}
