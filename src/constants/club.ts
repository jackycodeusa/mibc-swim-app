/**
 * Club details shown on the website pages (privacy, terms, contact links).
 *
 * REPLACE BEFORE LAUNCH: CLUB_CONTACT_EMAIL is a placeholder. Put the real
 * address the club reads for privacy, account and refund requests here; every
 * "Contact", "Request account deletion" and policy page uses this one value.
 */
export const CLUB_CONTACT_EMAIL = 'swim@yourclub.org';

export const SITE_NAME = 'MIBC Swim';
export const SITE_DESCRIPTION =
  'Book swim lessons, follow your swimmers’ progress and manage the lesson schedule at the Mercer Island Beach Club.';

/** Brand colours for the browser chrome, icons and splash. */
export const BRAND_NAVY = '#1E3A6D';
export const BRAND_SOFT_BLUE = '#E4EAF5';

/** A mailto: link to the club contact, with an optional subject. */
export function contactMailto(subject?: string, body?: string) {
  const q = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`]
    .filter(Boolean)
    .join('&');
  return `mailto:${CLUB_CONTACT_EMAIL}${q ? `?${q}` : ''}`;
}
