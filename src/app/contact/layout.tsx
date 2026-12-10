import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Contact Us — BatchFlow | Coaching Onboarding & Support',
  description:
    'Get in touch with the BatchFlow team for coaching class onboarding, Pro/Institute upgrades, custom batch setups, or parent & tutor support.',
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
