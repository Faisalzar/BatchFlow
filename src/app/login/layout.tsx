import type { Metadata } from 'next';
import React from 'react';
import { SITE_URL } from '@/lib/seo';
import { rubyFontVariables } from '../ruby-fonts';

export const metadata: Metadata = {
  title: 'Sign in · BatchFlow Coaching OS',
  description: 'Sign in to your BatchFlow Tutor Workspace, Parent Portal, or Student PIN console.',
  alternates: { canonical: `${SITE_URL}/login` },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <div className={rubyFontVariables}>{children}</div>;
}
