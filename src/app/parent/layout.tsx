import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Parent Portal · BatchFlow Coaching OS',
  robots: { index: false, follow: false },
};

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
