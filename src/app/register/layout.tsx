import type { Metadata } from 'next';
import React from 'react';
import { SITE_URL } from '@/lib/seo';
import { rubyFontVariables } from '../ruby-fonts';

export const metadata: Metadata = {
  title: 'Create Workspace · BatchFlow Coaching OS',
  description: 'Launch your Coaching Institute workspace with 0% UPI commission, automated attendance, and Parent Portals.',
  alternates: { canonical: `${SITE_URL}/register` },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <div className={rubyFontVariables}>{children}</div>;
}
