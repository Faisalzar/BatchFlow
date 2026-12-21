import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft, Compass, Home, LifeBuoy, LogIn } from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';

export const metadata: Metadata = {
  title: 'Page Not Found · BatchFlow Coaching OS',
  description: 'The BatchFlow page you requested could not be found.',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main className="min-h-screen bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4] flex flex-col justify-between px-4 py-6 sm:px-6 sm:py-8">
      <header className="mx-auto w-full max-w-4xl flex items-center justify-between gap-4">
        <Link href="/" className="inline-flex items-center">
          <ClassoraLogo size="sm" variant="ruby" subtitle="Tuition & Coaching OS" />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/85 dark:bg-[#260912] px-4 py-2 min-h-[44px] text-xs font-semibold hover:border-[#BE123C] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back Home</span>
        </Link>
      </header>

      <section className="mx-auto w-full max-w-xl my-12 rounded-3xl border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#19050B]/95 p-7 sm:p-10 text-center shadow-[0_24px_60px_-24px_rgba(38,9,18,0.2)] space-y-5">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1F2] dark:bg-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]">
          <Compass className="h-6 w-6" />
        </div>

        <div className="space-y-2">
          <p className="font-mono-num text-xs font-semibold uppercase tracking-[0.18em] text-[#BE123C] dark:text-[#FDA4AF]">
            HTTP 404 · Route Not Found
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            We couldn&apos;t find that BatchFlow page
          </h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
            The link may have moved, or the class mini-website address might contain a typo. Jump back to one of the active portals below.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#BE123C] hover:bg-[#9F1239] px-5 py-3 min-h-[44px] text-sm font-semibold text-white shadow-sm transition-colors"
          >
            <Home className="h-4 w-4" />
            <span>Homepage</span>
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white dark:bg-[#260912] px-5 py-3 min-h-[44px] text-sm font-semibold hover:border-[#BE123C] transition-colors"
          >
            <LogIn className="h-4 w-4" />
            <span>Portal Sign In</span>
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white dark:bg-[#260912] px-5 py-3 min-h-[44px] text-sm font-semibold hover:border-[#BE123C] transition-colors"
          >
            <LifeBuoy className="h-4 w-4" />
            <span>Contact Support</span>
          </Link>
        </div>
      </section>

      <footer className="mx-auto w-full max-w-4xl flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B4753] dark:text-rose-200/60">
        <span>BatchFlow · Coaching Management OS</span>
        <div className="flex items-center gap-4">
          <Link href="/privacy" className="hover:text-[#BE123C] dark:hover:text-white">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-[#BE123C] dark:hover:text-white">
            Terms
          </Link>
          <Link href="/refund-policy" className="hover:text-[#BE123C] dark:hover:text-white">
            Refund Policy
          </Link>
        </div>
      </footer>
    </main>
  );
}
