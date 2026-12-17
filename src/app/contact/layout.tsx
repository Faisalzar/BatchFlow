import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './contact-studio.css';

const interTight = localFont({
  src: [
    { path: '../fonts/inter-tight-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/inter-tight-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/inter-tight-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/inter-tight-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-inter-tight',
  display: 'swap',
});

const inter = localFont({
  src: [
    { path: '../fonts/inter-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/inter-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/inter-latin-600-normal.woff2', weight: '600', style: 'normal' },
  ],
  variable: '--font-inter',
  display: 'swap',
});

const instrumentSerif = localFont({
  src: [
    { path: '../fonts/instrument-serif-latin-400-italic.woff2', weight: '400', style: 'italic' },
  ],
  variable: '--font-instrument-italic',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Contact Us — BatchFlow | Coaching Onboarding & Support',
  description:
    'Get in touch with the BatchFlow team for coaching class onboarding, Pro/Institute upgrades, custom batch setups, or parent & tutor support.',
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${interTight.variable} ${inter.variable} ${instrumentSerif.variable} contact-ember`}
    >
      {children}
    </div>
  );
}
