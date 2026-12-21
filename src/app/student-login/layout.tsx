import type { Metadata } from 'next';
import React from 'react';
import { SITE_URL } from '@/lib/seo';
import { rubyFontVariables } from '../ruby-fonts';

export const metadata: Metadata = {
  title: 'Student PIN Portal · BatchFlow Coaching OS',
  description:
    'Enter your tutor-issued Student ID and 4-digit PIN to view daily homework, XP streaks, and exit quizzes.',
  alternates: { canonical: `${SITE_URL}/student-login` },
};

export default function StudentLoginLayout({ children }: { children: React.ReactNode }) {
  return <div className={rubyFontVariables}>{children}</div>;
}
