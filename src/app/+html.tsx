import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

import { BRAND_NAVY, SITE_DESCRIPTION, SITE_NAME } from '@/constants/club';
import { WEB_BASE } from '@/constants/web-base';
import { APPEARANCE_KEY } from '@/features/settings/appearance';

/** Dark mode: mark the page before it first paints, so it never flashes white. */
const MARK_DARK = `try{var a=localStorage.getItem('${APPEARANCE_KEY}');if(a==='dark'||(a==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.dataset.theme='dark'}catch(e){}`;

/**
 * The HTML page around the web app (web only, rendered on the server). Each
 * screen sets its own <title> with expo-router/head (see DocumentTitle).
 */
export default function Root({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>{`${SITE_NAME} Lessons`}</title>
        <meta name="description" content={SITE_DESCRIPTION} />
        <meta name="theme-color" content={BRAND_NAVY} />
        <meta name="application-name" content={SITE_NAME} />
        <meta property="og:site_name" content={SITE_NAME} />
        <meta property="og:type" content="website" />
        <meta property="og:description" content={SITE_DESCRIPTION} />
        <meta property="og:image" content={`${WEB_BASE}/og-image.png`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="icon" type="image/png" href={`${WEB_BASE}/favicon.png`} />
        <link rel="apple-touch-icon" href={`${WEB_BASE}/apple-touch-icon.png`} />
        <script dangerouslySetInnerHTML={{ __html: MARK_DARK }} />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
