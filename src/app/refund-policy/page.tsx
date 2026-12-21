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
  title: 'Refund & Cancellation Policy · BatchFlow Coaching OS',
  description:
    'Clarifies BatchFlow software subscription cancellation & refunds versus direct student tuition fee settlements handled by coaching classes.',
  alternates: { canonical: `${SITE_URL}/refund-policy` },
};

export default function RefundPolicyPage() {
  return (
    <LegalPageShell
      eyebrow="Billing & Cancellations"
      title="Refund & Cancellation Policy"
      subtitle="Clear distinction between BatchFlow software plan billing and student tuition fees paid directly to individual coaching institutes."
      lastUpdated="2026-12-21"
    >
      <section className="space-y-2">
        <h2>1. Direct Student Tuition Fees (Paid to Coaching Classes)</h2>
        <p>
          BatchFlow does <strong>not</strong> collect, hold, or process student tuition fees on behalf
          of coaching institutes. All student tuition fee transfers paid via UPI QR or cash go
          directly to the respective coaching class. Any fee refund, installment adjustment, or
          admission cancellation for a student must be requested directly from that coaching class.
        </p>
      </section>

      <section className="space-y-2">
        <h2>2. BatchFlow Software Plans &amp; Cancellations</h2>
        <ul>
          <li>
            <strong>Free Plan:</strong> Solo tutors testing or operating within published Free plan
            limits incur ₹0 charges and may close or stop using their workspace anytime.
          </li>
          <li>
            <strong>Paid Plan Upgrades &amp; Cancellations:</strong> Tutors on paid Pro or
            Institute plans may request plan cancellation before their next renewal cycle by
            contacting support. Once canceled, future recurring billing stops without forced lock-in.
          </li>
          <li>
            <strong>Erroneous / Duplicate Charges:</strong> If a verified duplicate or accidental
            billing charge occurs on a BatchFlow platform invoice, report it with your workspace
            email and transaction reference for review and reversal to the original payment method.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2>3. Billing &amp; Refund Support Contact</h2>
        <p>
          Reach our support desk directly on{' '}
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
          </a>{' '}
          or via the{' '}
          <Link href="/contact" className="underline text-[#BE123C] dark:text-[#FDA4AF]">
            Contact page
          </Link>
          .
        </p>
      </section>
    </LegalPageShell>
  );
}
