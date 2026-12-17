import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './contact-studio.css';

const bricolageDisplay = localFont({
  src: [
    { path: '../fonts/bricolage-grotesque-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/bricolage-grotesque-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/bricolage-grotesque-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/bricolage-grotesque-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-display',
  display: 'swap',
});

const plusJakartaBody = localFont({
  src: [
    { path: '../fonts/plus-jakarta-sans-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/plus-jakarta-sans-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/plus-jakarta-sans-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/plus-jakarta-sans-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-body',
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
  title: 'Contact Us — BatchFlow | Direct Support & Onboarding',
  description:
    'Reach the BatchFlow team directly on email or WhatsApp for tuition workspace setup, Pro/Institute plans, or parent & student portal support.',
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${bricolageDisplay.variable} ${plusJakartaBody.variable} ${instrumentSerif.variable} contact-ruby`}
    >
      {children}
    </div>
  );
}
