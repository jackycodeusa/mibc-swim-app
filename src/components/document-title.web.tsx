import { useGlobalSearchParams, usePathname } from 'expo-router';
import Head from 'expo-router/head';

import { SITE_NAME } from '@/constants/club';
import { useSession } from '@/features/auth/session';
import { FAMILY_SECTIONS, INSTRUCTOR_SECTIONS, MANAGER_SECTIONS, sectionTitle } from '@/features/navigation/role-nav';

const SCREENS: Record<string, string> = {
  '/': 'Sign in',
  '/sign-up': 'Create your account',
  '/forgot-password': 'Reset your password',
  '/privacy': 'Privacy Policy',
  '/health-data': 'Consumer Health Data Privacy Policy',
  '/terms': 'Terms of Use',
  '/checkout-done': 'Payment',
  '/family/student': 'Swimmer’s details',
  '/family/checkout': 'Book a lesson',
  '/family/sign-lesson': 'Lesson record',
  '/instructor/slot-editor': 'Open a time slot',
  '/instructor/lesson-record': 'Lesson slip',
  '/manager/add-instructor': 'Add an instructor',
  '/manager/add-manager': 'Add a manager',
};

const SECTIONS = { '/family': FAMILY_SECTIONS, '/instructor': INSTRUCTOR_SECTIONS, '/manager': MANAGER_SECTIONS } as const;

/** The page's own name for the browser tab, without the site name. */
export function pageTitle(pathname: string, section: string | undefined, needsSetup: boolean): string {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path in SECTIONS) {
    const list = SECTIONS[path as keyof typeof SECTIONS] as { key: string; title: string }[];
    return sectionTitle(list, section ?? list[0].key);
  }
  if (path === '/setup') return needsSetup ? 'Welcome' : 'Your profile';
  return SCREENS[path] ?? 'Page not found';
}

/**
 * Sets the browser tab title for every route, e.g. "Book a lesson · MIBC Swim".
 * Sections of a role's home (?section=book) get their own title too.
 */
export function DocumentTitle() {
  const pathname = usePathname();
  const { section } = useGlobalSearchParams<{ section?: string }>();
  const session = useSession();
  const title = `${pageTitle(pathname, typeof section === 'string' ? section : undefined, !!session?.needsSetup)} · ${SITE_NAME}`;
  return (
    <Head>
      <title>{title}</title>
      <meta property="og:title" content={title} />
    </Head>
  );
}
