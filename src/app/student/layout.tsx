import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Student Portal · BatchFlow Coaching OS',
  robots: { index: false, follow: false },
};

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
