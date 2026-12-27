import { useGlobalSearchParams, usePathname } from 'expo-router';
import Head from 'expo-router/head';

import { SITE_NAME } from '@/constants/club';
import { useSession } from '@/features/auth/session';
import { pageTitle } from '@/features/navigation/page-title';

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
