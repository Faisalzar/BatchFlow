import type { Metadata } from 'next';
import React from 'react';
import { rubyFontVariables } from '../ruby-fonts';

export const metadata: Metadata = {
  title: 'Create Workspace · BatchFlow Coaching OS',
  description: 'Launch your Coaching Institute workspace with 0% UPI commission, automated attendance, and Parent Portals.',
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <div className={rubyFontVariables}>{children}</div>;
}
