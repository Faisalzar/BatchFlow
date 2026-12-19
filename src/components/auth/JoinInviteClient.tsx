'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  GraduationCap,
  KeyRound,
  Phone,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { Tuition } from '@/types/database';
import '@/components/auth/portal-cinema.css';

export function JoinInviteClient({
  inviteCode = '',
  initialTuition = null,
}: {
  inviteCode?: string;
  initialTuition?: Tuition | null;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [videoReady, setVideoReady] = useState(false);

  const classLabel = initialTuition?.name || (inviteCode ? `Class ${inviteCode.toUpperCase()}` : 'your coaching class');

  return (
    <AuthRedirectGuard>
      <StudioCursor isDark={isDark} accent="ruby" />
      <div className="cinema-stage px-4 sm:px-8 py-6">
        {/* Background Video Canvas + Ruby Vignette Scrims */}
        <div className="cinema-bg-layer" aria-hidden="true">
          <div className="cinema-bg-fallback" />
          <video
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onCanPlay={() => setVideoReady(true)}
            onPlaying={() => setVideoReady(true)}
            className={`cinema-bg-video ${videoReady ? 'is-ready' : ''}`}
          >
            <source src="/videos/parent-study.mp4" type="video/mp4" />
          </video>
          <div className="cinema-bg-scrim" />
        </div>

        {/* Minimal Floating Header */}
        <header className="relative z-10 mx-auto w-full max-w-6xl flex items-center justify-between gap-3">
          <Link href="/" data-cursor="cta" className="inline-flex items-center">
            <ClassoraLogo variant="ruby" onDark showWordmark />
          </Link>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeToggle variant="ruby" />
            <Link
              href="/login?portal=parent"
              data-cursor="cta"
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/25 bg-black/45 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-white hover:border-rose-300/60 hover:bg-black/65 transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5 hidden sm:inline" />
              <span>Parent Sign In</span>
            </Link>
          </div>
        </header>

        {/* Centered Frosted Ruby Glass Notice Card */}
        <main className="relative z-10 mx-auto w-full max-w-[470px] my-8">
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45, ease: [0.22, 0.7, 0.2, 1] }}
            className="cinema-glass-card p-6 sm:p-8 space-y-5"
          >
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BE123C]/25 dark:border-rose-300/25 bg-[#FFF1F2] dark:bg-[#BE123C]/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#BE123C] dark:text-[#FDA4AF]">
                <Sparkles className="h-3.5 w-3.5" /> Direct Tutor Onboarding
              </span>
              <h1 className="cin-display text-2xl sm:text-[30px] font-bold tracking-tight leading-[1.08] pt-1">
                Parent logins are{' '}
                <span className="cin-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                  tutor-issued
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-[#5C3A45] dark:text-rose-200/75 leading-relaxed">
                Public parent self-registration is turned off on BatchFlow so your family records stay 100% private. Your tutor creates your account for <strong className="text-[#1D0B12] dark:text-white">{classLabel}</strong> right when enrolling your child.
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="rounded-2xl border border-rose-950/12 dark:border-rose-200/14 bg-white/75 dark:bg-[#14050B]/80 p-3.5 flex items-start gap-2.5">
                <Phone className="h-4 w-4 text-[#BE123C] dark:text-[#FB7185] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1D0B12] dark:text-white">
                    1. Parent Mobile + 6-Digit Passcode
                  </p>
                  <p className="text-[#5C3A45] dark:text-rose-200/70 mt-0.5 leading-relaxed">
                    Sign in using your registered 10-digit parent mobile number and the 6-digit Parent Passcode shared by your tutor via WhatsApp.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-rose-950/12 dark:border-rose-200/14 bg-white/75 dark:bg-[#14050B]/80 p-3.5 flex items-start gap-2.5">
                <GraduationCap className="h-4 w-4 text-[#BE123C] dark:text-[#FB7185] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1D0B12] dark:text-white">
                    2. Separate Student PIN Portal
                  </p>
                  <p className="text-[#5C3A45] dark:text-rose-200/70 mt-0.5 leading-relaxed">
                    Students sign in separately on Student Portal with their Student ID &amp; 4-digit PIN (homework &amp; quizzes only — zero fees visible).
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-rose-950/12 dark:border-rose-200/14 bg-white/75 dark:bg-[#14050B]/80 p-3.5 flex items-start gap-2.5">
                <UserCheck className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1D0B12] dark:text-white">
                    3. Automatic Sibling Grouping
                  </p>
                  <p className="text-[#5C3A45] dark:text-rose-200/70 mt-0.5 leading-relaxed">
                    Multiple children enrolled under the same parent mobile appear together under a single Parent Portal switcher.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <Link
                href="/login?portal=parent"
                data-cursor="cta"
                className="cinema-pill-cta"
              >
                <KeyRound className="h-4 w-4" />
                <span>Sign In to Parent Portal</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/student-login"
                data-cursor="cta"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/18 bg-white/75 dark:bg-black/30 px-4 py-2.5 text-xs font-semibold text-[#1D0B12] dark:text-rose-100 hover:border-[#BE123C]/50 transition-colors"
              >
                <GraduationCap className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                <span>Student? Open Student PIN Login</span>
              </Link>
            </div>

            <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#5C3A45] dark:text-rose-200/70">
              <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
              Zero public self-signup &middot; Tutor-verified parent access
            </p>
          </motion.div>
        </main>

        {/* Grounded Minimal Cinema Footer */}
        <footer className="relative z-10 text-center text-xs text-rose-100/70 flex flex-wrap items-center justify-center gap-3 pb-1">
          <span>&copy; 2026 BatchFlow &middot; Zariwala Coaching OS</span>
          <span>&middot;</span>
          <Link href="/login?portal=parent" className="hover:text-white underline underline-offset-2">
            Parent Login
          </Link>
          <span>&middot;</span>
          <Link href="/contact" className="hover:text-white underline underline-offset-2">
            Support
          </Link>
        </footer>
      </div>
    </AuthRedirectGuard>
  );
}
