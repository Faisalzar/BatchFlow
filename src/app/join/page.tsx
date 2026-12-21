import type { Metadata } from 'next';
import { JoinInviteClient } from '@/components/auth/JoinInviteClient';
import { SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Parent Portal Access — Tutor-Issued Login | BatchFlow',
  description:
    'Parent logins on BatchFlow are created directly by your coaching tutor. Sign in using your registered mobile number and 6-digit passcode.',
  alternates: { canonical: `${SITE_URL}/join` },
};

export default function JoinPage() {
  return <JoinInviteClient />;
}
