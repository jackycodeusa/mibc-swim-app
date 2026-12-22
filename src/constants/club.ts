/**
 * Club details shown on the website pages (privacy, terms, contact links).
 * From the club's website, https://www.mibeachclub.com/ (December 2026).
 *
 * LAUNCH CHECKLIST: `npm run check:launch` lists what is still missing.
 * - CLUB_CONTACT_EMAIL: the club's swim lessons address (confirmed by the
 *   club, December 2026), for privacy, account and refund requests. Leave it
 *   empty to make every Contact link call CLUB_PHONE instead.
 * - POLICIES_APPROVED: set to true once the club (ideally its lawyer) has
 *   approved /privacy, /health-data and /terms. Until then those pages show a
 *   "Draft for the club to review" notice.
 */
export const CLUB_NAME = 'Mercer Island Beach Club';
export const CLUB_CONTACT_EMAIL = 'swimlessons@mibeachclub.com';
export const CLUB_PHONE = '(206) 232-3125';
export const CLUB_PHONE_TEL = 'tel:+12062323125';
export const CLUB_ADDRESS = '8326 Avalon Dr., Mercer Island, WA 98040';
export const CLUB_WEBSITE = 'https://www.mibeachclub.com/';

/**
 * How long before a lesson a family must cancel (the club confirmed 24 hours).
 * Used by /terms and by the lesson slips parents sign, so they always agree.
 */
export const CANCEL_HOURS = 24;

/** True once the club has approved the privacy, health data and terms pages. */
export const POLICIES_APPROVED = false;

/** The "Last updated" date on the policy pages. Change it whenever a policy changes. */
export const POLICIES_UPDATED = 'December 2026';

export const SITE_NAME = 'MIBC Swim';
export const SITE_DESCRIPTION =
  'Book swim lessons, follow your swimmers’ progress and manage the lesson schedule at the Mercer Island Beach Club.';

/** Brand colours for the browser chrome, icons and splash. */
export const BRAND_NAVY = '#282B73';
export const BRAND_SOFT_BLUE = '#E6E7F2';

/** A mailto: link to the club contact, with an optional subject, or a call to the club when there's no email yet. */
export function contactMailto(subject?: string, body?: string) {
  if (!CLUB_CONTACT_EMAIL) return CLUB_PHONE_TEL;
  const q = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`]
    .filter(Boolean)
    .join('&');
  return `mailto:${CLUB_CONTACT_EMAIL}${q ? `?${q}` : ''}`;
}
