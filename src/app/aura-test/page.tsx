import type { Metadata } from 'next';
import localFont from 'next/font/local';
import AuraLanding from '@/components/aura/AuraLanding';
import './aura.css';

const auraInter = localFont({
  src: [
    { path: '../fonts/inter-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/inter-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/inter-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/inter-latin-700-normal.woff2', weight: '700', style: 'normal' },
    { path: '../fonts/inter-latin-800-normal.woff2', weight: '800', style: 'normal' },
    { path: '../fonts/inter-latin-900-normal.woff2', weight: '900', style: 'normal' },
  ],
  variable: '--font-aura-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Aura — Your email. Revitalized',
  description:
    'Aura is the premier inbox platform for the current era. It leverages powerful AI to organize, prioritize, and refine your messages into total clarity.',
  robots: { index: false, follow: false },
};

export default function AuraTestPage() {
  return <AuraLanding fontClassName={`${auraInter.className} ${auraInter.variable}`} />;
}
