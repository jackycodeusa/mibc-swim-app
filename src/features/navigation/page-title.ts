import { FAMILY_SECTIONS, INSTRUCTOR_SECTIONS, MANAGER_SECTIONS, sectionTitle } from '@/features/navigation/role-nav';

const SCREENS: Record<string, string> = {
  '/': 'Sign in',
  '/sign-up': 'Create your account',
  '/forgot-password': 'Reset your password',
  '/settings': 'Settings',
  '/privacy': 'Privacy Policy',
  '/health-data': 'Consumer Health Data Privacy Policy',
  '/terms': 'Terms of Use',
  '/accessibility': 'Accessibility',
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

/** The page's own name for the browser tab and the top of the page, without the site name. */
export function pageTitle(pathname: string, section: string | undefined, needsSetup: boolean): string {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path in SECTIONS) {
    const list = SECTIONS[path as keyof typeof SECTIONS] as { key: string; title: string }[];
    return sectionTitle(list, section ?? list[0].key);
  }
  if (path === '/setup') return needsSetup ? 'Welcome' : 'Your profile';
  return SCREENS[path] ?? 'Page not found';
}
