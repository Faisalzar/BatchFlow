import React, { type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';

export interface LegalPageShellProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  children: ReactNode;
}

export function LegalPageShell({
  eyebrow,
  title,
  subtitle,
  lastUpdated,
  children,
}: LegalPageShellProps) {
  return (
    <div className="min-h-screen bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4] flex flex-col justify-between">
      <header className="sticky top-0 z-30 border-b border-rose-950/10 dark:border-rose-200/10 bg-[#EBE3E2]/90 dark:bg-[#0E0307]/90 backdrop-blur-xl">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center shrink-0">
            <ClassoraLogo size="sm" variant="ruby" subtitle="Tuition & Coaching OS" />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/contact"
              className="hidden sm:inline-flex items-center rounded-full px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#52343D] dark:text-rose-200/85 hover:text-[#BE123C] dark:hover:text-white transition-colors"
            >
              Contact
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white/90 dark:bg-[#260912] px-4 py-2 min-h-[40px] text-xs font-semibold hover:border-[#BE123C] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back Home</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-10 sm:py-14 flex-1">
        <article className="rounded-3xl border border-rose-950/12 dark:border-rose-200/15 bg-white/92 dark:bg-[#19050B]/92 p-6 sm:p-10 shadow-[0_20px_50px_-26px_rgba(38,9,18,0.16)] space-y-8">
          <header className="border-b border-rose-950/10 dark:border-rose-200/10 pb-6 space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#BE123C] dark:text-[#FDA4AF]">
              {eyebrow}
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#1B0D11] dark:text-white">
              {title}
            </h1>
            <p className="text-sm sm:text-base text-[#5E454C] dark:text-rose-200/80 leading-relaxed">
              {subtitle}
            </p>
            <p className="text-xs font-mono-num text-[#765F66] dark:text-rose-200/55 pt-1">
              Last reviewed: {lastUpdated}
            </p>
          </header>

          <div className="space-y-6 text-sm leading-relaxed text-[#3A1B24] dark:text-rose-100/90 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-[#1B0D11] dark:[&_h2]:text-white [&_h2]:pt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5">
            {children}
          </div>
        </article>
      </main>

      <footer className="border-t border-rose-950/10 dark:border-rose-200/10 py-6 px-4 sm:px-6">
        <div className="mx-auto max-w-4xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6B4753] dark:text-rose-200/60">
          <span>&copy; 2026 BatchFlow &middot; Coaching Management OS</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/privacy" className="hover:text-[#BE123C] dark:hover:text-white py-1">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-[#BE123C] dark:hover:text-white py-1">
              Terms of Use
            </Link>
            <Link href="/refund-policy" className="hover:text-[#BE123C] dark:hover:text-white py-1">
              Refund &amp; Cancellation
            </Link>
            <Link href="/contact" className="hover:text-[#BE123C] dark:hover:text-white py-1">
              Contact Us
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
