'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Flame,
  GraduationCap,
  HelpCircle,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BatchFlowLoader } from '@/components/ui/BatchFlowLoader';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { submitStudentPortalLogin } from '@/lib/student-auth-client';
import '@/components/auth/portal-cinema.css';

function StudentLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const initialTabParam = searchParams.get('tab');

  const [tab, setTab] = useState<'login' | 'access'>(
    initialTabParam === 'access' ? 'access' : 'login'
  );
  const [studentCode, setStudentCode] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');
  const [videoReady, setVideoReady] = useState(false);

  useEffect(() => {
    setTab(initialTabParam === 'access' ? 'access' : 'login');
  }, [initialTabParam]);

  const performLogin = async (code: string, pinVal: string) => {
    setLoading(true);
    const res = await submitStudentPortalLogin(code, pinVal, { honeypot, botToken });
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'Invalid Student ID or PIN.');
      return;
    }
    toast.success(`Welcome back, ${res.fullName ?? 'Scholar'}!`);
    router.replace('/student');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(studentCode, pin);
  };

  return (
    <AuthRedirectGuard studentOnly checkStudent>
      <StudioCursor isDark={isDark} accent="ruby" />
      <div className="cinema-ruby-root flex flex-col justify-between p-4 sm:p-6">
        {/* Fixed Fullscreen Books Video Backdrop */}
        <div className="cinema-video-stage" aria-hidden="true">
          <video
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onCanPlay={() => setVideoReady(true)}
            className={`cinema-video-media ${videoReady ? 'opacity-100' : 'opacity-85'} transition-opacity duration-700`}
            src="/videos/student-books.mp4"
          />
          <div className="cinema-scrim" />
          <div className="cinema-halo" />
        </div>

        {/* Top Floating Cinema Nav Bar */}
        <header className="relative z-10 mx-auto w-full max-w-6xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" data-cursor="cta" className="inline-flex items-center">
              <ClassoraLogo variant="ruby" onDark showWordmark subtitle="Scholar Portal" hideSubtitleOnMobile />
            </Link>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeToggle variant="ruby" />
            <Link
              href="/login"
              data-cursor="cta"
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/25 bg-black/45 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-white hover:border-rose-300/60 hover:bg-black/65 transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5 hidden sm:inline" />
              <span>Tutor / Parent Login</span>
            </Link>
          </div>
        </header>

        {/* Centered Frosted Ruby Glass Student Card */}
        <main className="relative z-10 mx-auto w-full max-w-[432px] my-8">
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45, ease: [0.22, 0.7, 0.2, 1] }}
            className="cinema-glass-card p-6 sm:p-8"
          >
            <BotProtectionFields
              honeypot={honeypot}
              onHoneypotChange={setHoneypot}
              onBotTokenReady={setBotToken}
            />

            {/* Top Segmented Mode Switcher */}
            <div
              role="tablist"
              aria-label="Student login options"
              className="grid grid-cols-2 gap-1 rounded-2xl border border-rose-950/15 dark:border-rose-200/16 bg-[#1D0B12]/90 dark:bg-[#0B0206]/90 p-1 mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'login'}
                onClick={() => setTab('login')}
                data-cursor="cta"
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'login'
                    ? 'bg-gradient-to-r from-[#BE123C] to-[#E11D48] text-white shadow-sm'
                    : 'text-rose-100/70 hover:text-white'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Sign In (ID &amp; PIN)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'access'}
                onClick={() => setTab('access')}
                data-cursor="cta"
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'access'
                    ? 'bg-gradient-to-r from-[#BE123C] to-[#E11D48] text-white shadow-sm'
                    : 'text-rose-100/70 hover:text-white'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                How to Get Access
              </button>
            </div>

            {tab === 'login' ? (
              <>
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BE123C]/25 dark:border-rose-300/25 bg-[#FFF1F2] dark:bg-[#BE123C]/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#BE123C] dark:text-[#FDA4AF]">
                    <GraduationCap className="h-3.5 w-3.5" /> Student Study Space
                  </span>
                  <h1 className="cin-display text-2xl sm:text-[30px] font-bold tracking-tight leading-[1.08] pt-1">
                    Open your study{' '}
                    <span className="cin-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                      shelf
                    </span>
                  </h1>
                  <p className="text-xs sm:text-sm text-[#5C3A45] dark:text-rose-200/72 leading-relaxed">
                    Enter your Student ID and 4-digit PIN from your tutor to open homework, XP streaks, notes, and exit quizzes.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="sl-student-code"
                      className="block text-xs font-semibold mb-1.5"
                    >
                      Student ID
                    </label>
                    <div className="cinema-input-shell">
                      <GraduationCap className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/65 shrink-0" />
                      <input
                        id="sl-student-code"
                        type="text"
                        required
                        value={studentCode}
                        onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                        placeholder="e.g., CLS-101"
                        className="w-full bg-transparent text-sm font-mono-num uppercase tracking-wider outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="sl-student-pin"
                      className="block text-xs font-semibold mb-1.5"
                    >
                      4-Digit Secret PIN
                    </label>
                    <div className="cinema-input-shell">
                      <KeyRound className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/65 shrink-0" />
                      <input
                        id="sl-student-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        pattern="\d{4}"
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="••••"
                        className="w-full bg-transparent text-base font-mono-num tracking-[0.42em] outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    data-cursor="cta"
                    className="cinema-pill-cta disabled:opacity-60 cursor-pointer"
                  >
                    <Flame className="h-4 w-4" />
                    <span>{loading ? 'Unlocking Portal...' : 'Enter Student Portal'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BE123C]/25 dark:border-rose-300/25 bg-[#FFF1F2] dark:bg-[#BE123C]/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#BE123C] dark:text-[#FDA4AF]">
                    Privacy First Access
                  </span>
                  <h1 className="cin-display text-2xl font-bold tracking-tight pt-1">
                    How Students Get{' '}
                    <span className="cin-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                      Access
                    </span>
                  </h1>
                  <p className="text-xs leading-relaxed text-[#5C3A45] dark:text-rose-200/75">
                    To protect student privacy across coaching classes, students never self-register with public emails:
                  </p>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="rounded-2xl border border-rose-950/12 dark:border-rose-200/14 bg-white/75 dark:bg-[#14050B]/80 p-3.5 flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">1. Ask your Tutor for your ID &amp; 4-digit PIN</p>
                      <p className="text-[#5C3A45] dark:text-rose-200/70 mt-0.5 leading-relaxed">
                        Your tutor enables Student Login inside their Students tab and shares your code (like{' '}
                        <span className="font-mono-num font-semibold">CLS-101</span>) &amp; PIN.
                      </p>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-rose-950/12 dark:border-rose-200/14 bg-white/75 dark:bg-[#14050B]/80 p-3.5 flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-[#BE123C] dark:text-[#FB7185] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">2. Parents log in with Mobile &amp; Passcode</p>
                      <p className="text-[#5C3A45] dark:text-rose-200/70 mt-0.5 leading-relaxed">
                        For attendance alerts and fee receipts, parents use their tutor-issued mobile &amp; 6-digit passcode via{' '}
                        <Link
                          href="/login?portal=parent"
                          className="font-semibold text-[#BE123C] dark:text-[#FDA4AF] underline"
                        >
                          Parent Login →
                        </Link>
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('login')}
                  data-cursor="cta"
                  className="cinema-pill-cta cursor-pointer"
                >
                  <span>I have my ID &amp; PIN — Go to Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#5C3A45] dark:text-rose-200/70">
              <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
              Academic View Only &mdash; Zero Fee or Invoice Data Shown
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

export default function StudentLoginPage() {
  return (
    <Suspense fallback={<BatchFlowLoader label="Opening Student PIN workspace..." />}>
      <StudentLoginContent />
    </Suspense>
  );
}
