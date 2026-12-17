import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './contact-studio.css';

const syne = localFont({
  src: [
    { path: '../fonts/syne-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/syne-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/syne-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-syne',
  display: 'swap',
});

const spaceGrotesk = localFont({
  src: [
    { path: '../fonts/space-grotesk-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/space-grotesk-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/space-grotesk-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/space-grotesk-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-space',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Contact Us — BatchFlow | Coaching Onboarding & Support',
  description:
    'Get in touch with the BatchFlow team for coaching class onboarding, Pro/Institute upgrades, custom batch setups, or parent & tutor support.',
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${syne.variable} ${spaceGrotesk.variable} contact-studio`}>
      {children}
    </div>
  );
}
