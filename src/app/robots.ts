import type { MetadataRoute } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://batchflow-app.vercel.app';

export default function robots(): MetadataRoute.Robots {
  const disallowedPrivatePaths = [
    '/admin/',
    '/tutor/',
    '/parent/',
    '/student/',
    '/api/',
    '/reset-password',
    '/aura-test',
  ];

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: disallowedPrivatePaths,
      },
      {
        userAgent: 'Googlebot',
        allow: '/',
        disallow: disallowedPrivatePaths,
      },
      {
        userAgent: 'Bingbot',
        allow: '/',
        disallow: disallowedPrivatePaths,
      },
      {
        userAgent: 'OAI-SearchBot',
        allow: '/',
        disallow: disallowedPrivatePaths,
      },
      {
        userAgent: 'GPTBot',
        allow: '/',
        disallow: disallowedPrivatePaths,
      },
      {
        userAgent: 'PerplexityBot',
        allow: '/',
        disallow: disallowedPrivatePaths,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
