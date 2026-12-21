import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Tutor Workspace · BatchFlow Coaching OS',
  robots: { index: false, follow: false },
};

export default function TutorLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
