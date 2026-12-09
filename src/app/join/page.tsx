import type { Metadata } from 'next';
import { JoinInviteClient } from '@/components/auth/JoinInviteClient';

export const metadata: Metadata = {
  title: 'Parent Sign Up — Join Tuition Class | BatchFlow',
  description:
    'Join your tutor’s class on BatchFlow using your Class Invite Code to track attendance, homework, and UPI/Cash fees for all siblings.',
};

export default function JoinPage() {
  return <JoinInviteClient />;
}
