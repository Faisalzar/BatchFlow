import type { Metadata } from 'next';
import React from 'react';
import { rubyFontVariables } from '../ruby-fonts';

export const metadata: Metadata = {
  title: 'Platform Admin · BatchFlow Coaching OS',
  description: 'Restricted BatchFlow platform founder and multi-tenant operations console.',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className={rubyFontVariables}>{children}</div>;
}
