import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPageShell } from '@/components/legal/LegalPageShell';
import { SITE_URL, VERIFIED_SUPPORT_EMAIL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Terms of Use · BatchFlow Coaching OS',
  description:
    'Terms governing tutor coaching workspaces, parent portals, student PIN access, anti-corruption locks, and data ownership on BatchFlow.',
  alternates: { canonical: `${SITE_URL}/terms` },
};

export default function TermsOfUsePage() {
  return (
    <LegalPageShell
      eyebrow="Service Terms"
      title="Terms of Use"
      subtitle="Clear responsibilities for coaching institutes, tutors, parents, and students using the BatchFlow platform."
      lastUpdated="2026-12-21"
    >
      <section className="space-y-2">
        <h2>1. Workspace Eligibility &amp; Account Integrity</h2>
        <ul>
          <li>
            Tutor accounts require verified email OTP confirmation. Once verified during
            registration, the verified email remains locked during the onboarding window to prevent
            impersonation.
          </li>
          <li>
            Parent and Student credentials are issued strictly by the enrolled coaching institute
            tutor. Parents are prompted to replace temporary 24-hour passcodes with a custom 6-digit
            PIN (with optional biometric passkey support).
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2>2. Ownership of Coaching Data &amp; Direct UPI Payments</h2>
        <ul>
          <li>
            Each coaching class retains ownership of its student rosters, attendance logs, uploaded
            study materials, and parent communication records.
          </li>
          <li>
            BatchFlow does not intermediate student tuition fee transfers. Fees paid via a
            tutor&apos;s displayed UPI QR or cash settle directly between the parent/student and
            the coaching institute with zero gateway commission charged by BatchFlow.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2>3. Anti-Corruption &amp; Single-Use Audit Locks</h2>
        <p>
          To protect academic and financial integrity, saved attendance marks, fee receipts, test
          scores, homework reviews, and certificates are write-once locked. Edits to locked entries
          require a logged correction request and single-use administrator unlock.
        </p>
      </section>

      <section className="space-y-2">
        <h2>4. Acceptable Use</h2>
        <p>
          Automated scraping, credential sharing across unauthorized institutes, bypassing 20-second
          Door QR checks, or uploading unlawful/infringing content is prohibited and may result in
          workspace suspension.
        </p>
      </section>

      <section className="space-y-2">
        <h2>5. Related Policies &amp; Support</h2>
        <p>
          Please review our{' '}
          <Link href="/privacy" className="underline text-[#BE123C] dark:text-[#FDA4AF]">
            Privacy Policy
          </Link>{' '}
          and{' '}
          <Link href="/refund-policy" className="underline text-[#BE123C] dark:text-[#FDA4AF]">
            Refund &amp; Cancellation Policy
          </Link>
          . Questions can be sent to{' '}
          <a
            href={`mailto:${VERIFIED_SUPPORT_EMAIL}`}
            className="underline text-[#BE123C] dark:text-[#FDA4AF]"
          >
            {VERIFIED_SUPPORT_EMAIL}
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
