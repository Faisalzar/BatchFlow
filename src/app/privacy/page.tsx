import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPageShell } from '@/components/legal/LegalPageShell';
import {
  SITE_URL,
  VERIFIED_SUPPORT_EMAIL,
  VERIFIED_SUPPORT_PHONE_DISPLAY,
  VERIFIED_SUPPORT_PHONE_E164,
} from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Privacy Policy · BatchFlow Coaching OS',
  description:
    'How BatchFlow collects, isolates, stores, and safeguards tutor, parent, student, and inquiry data in India.',
  alternates: { canonical: `${SITE_URL}/privacy` },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      eyebrow="Privacy & Data Protection"
      title="Privacy Policy"
      subtitle="Transparent explanation of the data BatchFlow collects, how each coaching institute's records stay isolated, and how parents, students, and tutors can request corrections or erasure."
      lastUpdated="2026-12-21"
    >
      <section className="space-y-2">
        <h2>1. Scope &amp; Platform Role</h2>
        <p>
          BatchFlow provides multi-tenant coaching and tuition management software connecting coaching
          owners (&ldquo;Tutors&rdquo;), parents/guardians (&ldquo;Parents&rdquo;), and students
          (&ldquo;Students&rdquo;). This policy covers data processed on{' '}
          <span className="font-mono-num">{SITE_URL}</span>.
        </p>
      </section>

      <section className="space-y-2">
        <h2>2. Data We Collect &amp; Purpose</h2>
        <ul>
          <li>
            <strong>Tutor Workspace Accounts:</strong> Full name, verified email address, mobile /
            WhatsApp number, coaching class name, batch schedules, optional campus address, and
            tutor-configured UPI ID / QR details for fee collection display.
          </li>
          <li>
            <strong>Parent &amp; Student Academic Records:</strong> Tutor-enrolled student names,
            batch levels, parent mobile numbers and 6-digit passcodes (or optional device WebAuthn
            passkeys), student 4-digit PINs, attendance logs, fee ledger entries, homework uploads,
            MCQ quiz scores, and issued certificates.
          </li>
          <li>
            <strong>Website Inquiries:</strong> Name, phone/WhatsApp number, email, optional class
            name, and message submitted through the{' '}
            <Link href="/contact" className="underline text-[#BE123C] dark:text-[#FDA4AF]">
              Contact Us
            </Link>{' '}
            form or a coaching class&apos;s public inquiry form, solely to respond to support or
            onboarding requests.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2>3. Children&apos;s &amp; Student Data Safeguards</h2>
        <p>
          Student profiles cannot self-register publicly. Student records and Student PIN portals are
          created directly by the coaching tutor in coordination with the enrolled parent or
          guardian. BatchFlow does <strong>not</strong> run behavioral advertising, ad retargeting,
          or third-party marketing profiles on student or parent accounts.
        </p>
      </section>

      <section className="space-y-2">
        <h2>4. Cookies &amp; Browser Storage</h2>
        <p>
          BatchFlow currently uses <strong>only strictly necessary</strong> browser cookies and
          local/session storage required for authentication sessions, student portal cookies, theme
          preference, and registration OTP verification state. No third-party analytics, Google Ads,
          or advertising pixels are active on this site.
        </p>
      </section>

      <section className="space-y-2">
        <h2>5. Hosting, Storage &amp; Multi-Tenant Isolation</h2>
        <ul>
          <li>
            Application hosting is served over HTTPS via Vercel, and database/file storage is
            managed on Supabase with PostgreSQL Row-Level Security (RLS) isolating each coaching
            class&apos;s records from other workspaces.
          </li>
          <li>
            Sensitive security events (including failed sign-ins, PIN reset requests, and
            Admin-approved record edits) are recorded in restricted audit logs accessible to the
            platform administrator.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2>6. Indian Digital Personal Data Protection Readiness &amp; Contact</h2>
        <p>
          We structure data minimisation, access controls, and correction/erasure workflows to align
          with India&apos;s Information Technology Act, 2000 (and applicable rules) as well as the
          Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025 phased rollout. This notice
          is operational documentation and does not constitute a formal legal certification.
        </p>
        <p>
          For data access, correction, parent consent inquiries, or deletion requests, contact us
          directly at{' '}
          <a
            href={`mailto:${VERIFIED_SUPPORT_EMAIL}`}
            className="underline text-[#BE123C] dark:text-[#FDA4AF]"
          >
            {VERIFIED_SUPPORT_EMAIL}
          </a>{' '}
          or{' '}
          <a
            href={`tel:${VERIFIED_SUPPORT_PHONE_E164}`}
            className="underline text-[#BE123C] dark:text-[#FDA4AF]"
          >
            {VERIFIED_SUPPORT_PHONE_DISPLAY}
          </a>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
