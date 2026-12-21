import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './home-ascend.css';
import { HomeAscendClient } from '@/components/home/HomeAscendClient';
import { buildHomeJsonLd, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  alternates: {
    canonical: `${SITE_URL}/`,
  },
};

const bricolageDisplay = localFont({
  src: [
    { path: './fonts/bricolage-grotesque-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/bricolage-grotesque-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './fonts/bricolage-grotesque-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/bricolage-grotesque-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-display',
  display: 'swap',
});

const plusJakartaBody = localFont({
  src: [
    { path: './fonts/plus-jakarta-sans-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/plus-jakarta-sans-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: './fonts/plus-jakarta-sans-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/plus-jakarta-sans-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-body',
  display: 'swap',
});

const instrumentSerif = localFont({
  src: [
    { path: './fonts/instrument-serif-latin-400-italic.woff2', weight: '400', style: 'italic' },
  ],
  variable: '--font-instrument-italic',
  display: 'swap',
});

const caveatHand = localFont({
  src: [
    { path: './fonts/caveat-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/caveat-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-handwriting',
  display: 'swap',
});

export default function HomePage() {
  const jsonLd = buildHomeJsonLd();
  return (
    <div
      className={`${bricolageDisplay.variable} ${plusJakartaBody.variable} ${instrumentSerif.variable} ${caveatHand.variable}`}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HomeAscendClient />
    </div>
  );
}
