'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, useScroll, useTransform } from 'framer-motion';
import {
  ArrowRight,
  Award,
  Banknote,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  Command,
  FileText,
  GraduationCap,
  Layers,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import {
  DotGrid,
  Magnet,
  ShinyText,
  SplitText,
  SpotlightCard,
} from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';

export default function LandingPage() {
  const router = useRouter();
  const { enterDemoMode } = useClassora();
  const heroRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const cardTopY = useTransform(scrollYProgress, [0, 1], [0, -28]);
  const cardMidY = useTransform(scrollYProgress, [0, 1], [0, -48]);
  const cardBotY = useTransform(scrollYProgress, [0, 1], [0, -18]);

  const [bentoSession, setBentoSession] = useState<'Morning' | 'Evening'>('Morning');
  const [bentoSibling, setBentoSibling] = useState<'Aarav' | 'Ananya'>('Aarav');

  const handleDemoLaunch = (
    preset: 'tutor_brightspark' | 'tutor_vertex' | 'parent_deshmukh' | 'admin',
    targetPath: string
  ) => {
    enterDemoMode(preset);
    router.push(targetPath);
  };

  return (
    <div className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] text-[#09090B] dark:text-zinc-50">
      {/* Crisp Editorial Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[#E4E4E7] dark:border-white/[0.08] bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 py-3">
          <Link href="/" className="shrink-0">
            <ClassoraLogo subtitle="Tuition & Coaching OS" />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#52525B] dark:text-zinc-400">
            <a href="#features" className="hover:text-[#09090B] dark:hover:text-white transition-colors">
              Features
            </a>
            <a href="#sandbox" className="hover:text-[#09090B] dark:hover:text-white transition-colors">
              Live Sandbox
            </a>
            <a href="#pricing" className="hover:text-[#09090B] dark:hover:text-white transition-colors">
              Pricing
            </a>
            <Link href="/student-login" className="hover:text-[#09090B] dark:hover:text-white transition-colors">
              Student Login
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="hidden sm:inline-flex items-center rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 text-sm font-medium text-[#09090B] dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
            >
              Login
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#09090B] hover:bg-zinc-800 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white transition-colors shadow-sm"
            >
              <span className="hidden sm:inline">Create Free Workspace</span>
              <span className="sm:hidden">Start Free</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section with Interactive DotGrid Canvas & Floating Motion Showcase */}
      <div ref={heroRef}>
        <DotGrid className="pt-12 pb-16 sm:pt-20 sm:pb-24 px-4 sm:px-6 border-b border-[#E4E4E7] dark:border-white/[0.08]">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-1.5 shadow-editorial">
                  <span className="h-2 w-2 rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6]" />
                  <ShinyText
                    text="Built for Modern Tutors & Coaching Classes — KG to College & Competitive Exams"
                    className="text-xs sm:text-sm"
                  />
                </div>

                <SplitText
                  as="h1"
                  text="Run Your Entire Tuition Class Without Paper Registers or Fee Chaos."
                  className="text-3xl sm:text-5xl lg:text-[3.25rem] font-bold tracking-[-0.03em] leading-[1.09] text-[#09090B] dark:text-white"
                />

                <p className="max-w-xl text-base sm:text-[17px] text-[#52525B] dark:text-zinc-400 leading-relaxed">
                  From home tutors teaching{' '}
                  <strong className="font-semibold text-[#09090B] dark:text-zinc-100">KG–10th Std</strong> to{' '}
                  <strong className="font-semibold text-[#09090B] dark:text-zinc-100">11th–12th Science &amp; Commerce</strong>,{' '}
                  <strong className="font-semibold text-[#09090B] dark:text-zinc-100">JEE/NEET</strong> &amp; degree batches.
                  Track flexible Morning/Evening sessions,{' '}
                  <span className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">Zero-Fee UPI &amp; Cash</span>{' '}
                  payments, 1-tap WhatsApp updates, and PDF receipts — at ₹0 operational cost.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Magnet>
                    <Link
                      href="/register"
                      className="inline-flex items-center gap-2 rounded-xl bg-[#09090B] hover:bg-zinc-800 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-6 py-3.5 text-sm sm:text-base font-semibold text-white shadow-editorial transition-colors"
                    >
                      Create Your Free Tuition Workspace
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Magnet>
                  <a
                    href="#sandbox"
                    className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-5 py-3.5 text-sm sm:text-base font-semibold text-[#09090B] dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
                  >
                    Explore Live Sandbox
                  </a>
                  <Link
                    href="/student-login"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline"
                  >
                    <GraduationCap className="h-4 w-4" />
                    Student Portal Login
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                    100% Isolated Multi-Tenant SaaS
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                    Direct UPI QR + Cash Ledger
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                    Free Forever up to 20 Students
                  </span>
                </div>
              </div>

              {/* Live Interactive Motion Showcase (3 Layered Floating Cards with Scroll Parallax) */}
              <div className="lg:col-span-6 relative">
                <div className="relative space-y-4 sm:py-4">
                  {/* Card 1: Live Morning/Evening Attendance Check-In */}
                  <motion.div
                    style={{ y: cardTopY }}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <motion.div
                      animate={{ y: [-4, 4, -4] }}
                      transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                      className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 shadow-editorial"
                    >
                      <div className="flex items-center justify-between border-b border-zinc-100 dark:border-white/[0.06] pb-3">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669]">
                            <CalendarCheck2 className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-[#09090B] dark:text-white">
                              Flexible Session Check-In
                            </p>
                            <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
                              Same-day Morning + Evening drop-ins
                            </p>
                          </div>
                        </div>
                        <span className="rounded-full bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-2.5 py-0.5 text-[11px] font-semibold text-[#059669] dark:text-emerald-300 font-mono-num">
                          24 / 26 Present
                        </span>
                      </div>

                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        <div className="flex items-center justify-between rounded-xl border border-zinc-100 dark:border-white/[0.06] bg-[#F9F9FB] dark:bg-zinc-900/70 px-3 py-2">
                          <div>
                            <p className="text-xs font-semibold">Aarav Deshmukh</p>
                            <p className="text-[11px] text-[#52525B] dark:text-zinc-400">8th Std · CBSE</p>
                          </div>
                          <span className="rounded-md bg-[#ECFDF5] dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-[#059669]">
                            Morning ✓
                          </span>
                        </div>
                        <div className="flex items-center justify-between rounded-xl border border-zinc-100 dark:border-white/[0.06] bg-[#F9F9FB] dark:bg-zinc-900/70 px-3 py-2">
                          <div>
                            <p className="text-xs font-semibold">Rohan Kulkarni</p>
                            <p className="text-[11px] text-[#52525B] dark:text-zinc-400">10th Std · Dual</p>
                          </div>
                          <span className="rounded-md bg-[#F0F9FF] dark:bg-sky-950/60 px-2 py-0.5 text-[10px] font-semibold text-[#0369A1] dark:text-sky-300">
                            AM ✓ · PM ✓
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  </motion.div>

                  {/* Card 2: Instant UPI / Cash Fee Receipt */}
                  <motion.div
                    style={{ y: cardMidY }}
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.55, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="sm:ml-6"
                  >
                    <motion.div
                      animate={{ y: [5, -5, 5] }}
                      transition={{ duration: 6.8, repeat: Infinity, ease: 'easeInOut' }}
                      className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 shadow-editorial"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-[11px] font-medium text-[#52525B] dark:text-zinc-400">
                            Zero-Commission Ledger
                          </p>
                          <p className="font-mono-num text-xl font-bold text-[#09090B] dark:text-white mt-0.5">
                            ₹18,400{' '}
                            <span className="text-xs font-normal text-[#52525B] dark:text-zinc-400">
                              collected
                            </span>
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">
                          <FileText className="h-3.5 w-3.5" /> PDF Receipt
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-3 py-1 text-[11px] font-semibold text-[#0369A1] dark:text-sky-300 font-mono-num">
                          <Smartphone className="h-3 w-3" /> UPI · ₹11,800 (UTR 8842)
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/60 px-3 py-1 text-[11px] font-semibold text-[#B45309] dark:text-amber-300 font-mono-num">
                          <Banknote className="h-3 w-3" /> Cash · ₹6,600
                        </span>
                      </div>
                    </motion.div>
                  </motion.div>

                  {/* Card 3: Parent Sibling Switcher & WhatsApp */}
                  <motion.div
                    style={{ y: cardBotY }}
                    initial={{ opacity: 0, y: 28 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.55, delay: 0.36, ease: [0.22, 1, 0.36, 1] }}
                    className="sm:mr-8"
                  >
                    <motion.div
                      animate={{ y: [-3, 4, -3] }}
                      transition={{ duration: 7.4, repeat: Infinity, ease: 'easeInOut' }}
                      className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 shadow-editorial flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#F0F9FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-[#3B82F6]">
                          <Users className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-xs font-semibold text-[#09090B] dark:text-white">
                            Parent Sibling Switcher
                          </p>
                          <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
                            Aarav (8th) · Ananya (5th) — 1 Login
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] px-3 py-1 text-[11px] font-semibold text-white">
                        <MessageCircle className="h-3 w-3" /> 1-Tap WhatsApp
                      </span>
                    </motion.div>
                  </motion.div>
                </div>
              </div>
            </div>
          </div>
        </DotGrid>
      </div>

      {/* Sleek Floating Command Pill — 1-Click Interactive Demo Sandbox Bar */}
      <section id="sandbox" className="px-4 sm:px-6 -mt-8 relative z-20">
        <div className="mx-auto max-w-6xl rounded-3xl border border-[#E4E4E7] dark:border-white/10 bg-white/95 dark:bg-[#121215]/95 backdrop-blur-xl p-5 sm:p-6 shadow-editorial">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#09090B] dark:bg-[#3B82F6] text-white shrink-0">
                <Command className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-[#3B82F6]">
                  Interactive Demo Sandbox · Fictional Sample Data Only
                </p>
                <h2 className="text-base sm:text-lg font-semibold text-[#09090B] dark:text-white">
                  Preview Every Role &amp; Multi-Tenant Isolation Instantly
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <Link
                href="/t/brightspark-demo"
                className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-1.5 font-medium hover:border-[#1D4ED8] transition-colors"
              >
                Mini-Site: BrightSpark →
              </Link>
              <Link
                href="/t/vertex-demo"
                className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-1.5 font-medium hover:border-[#1D4ED8] transition-colors"
              >
                Mini-Site: Vertex Scholars →
              </Link>
              <button
                type="button"
                onClick={() => handleDemoLaunch('admin', '/admin')}
                className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-1.5 font-medium hover:border-[#1D4ED8] transition-colors cursor-pointer"
              >
                Super Admin →
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => handleDemoLaunch('tutor_brightspark', '/tutor')}
              className="group flex flex-col items-start rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-zinc-900/70 p-4 text-left hover:border-[#1D4ED8] dark:hover:border-[#3B82F6] hover:bg-white dark:hover:bg-zinc-900 transition-all cursor-pointer"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#1D4ED8] text-white mb-2.5">
                <BookOpen className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold text-[#09090B] dark:text-white group-hover:text-[#1D4ED8] dark:group-hover:text-[#3B82F6]">
                Preview Demo: BrightSpark Tuition (KG–10th Tutor)
              </span>
              <span className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                8 students, sibling discounts, Morning + Evening dual check-ins, Cash &amp; UPI fees
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleDemoLaunch('tutor_vertex', '/tutor')}
              className="group flex flex-col items-start rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-zinc-900/70 p-4 text-left hover:border-[#1D4ED8] dark:hover:border-[#3B82F6] hover:bg-white dark:hover:bg-zinc-900 transition-all cursor-pointer"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#09090B] dark:bg-zinc-700 text-white mb-2.5">
                <Layers className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold text-[#09090B] dark:text-white group-hover:text-[#1D4ED8] dark:group-hover:text-[#3B82F6]">
                Preview Demo: Vertex Scholars Academy (11th–12th &amp; NEET Tutor)
              </span>
              <span className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                5 isolated senior/college learners across Science, Commerce, NEET &amp; FY BCom
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleDemoLaunch('parent_deshmukh', '/parent')}
              className="group flex flex-col items-start rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-zinc-900/70 p-4 text-left hover:border-[#059669] hover:bg-white dark:hover:bg-zinc-900 transition-all cursor-pointer"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#059669] text-white mb-2.5">
                <Users className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold text-[#09090B] dark:text-white group-hover:text-[#059669]">
                Preview Demo: Parent Portal (2 Siblings)
              </span>
              <span className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                Switch between Aarav (8th) &amp; Ananya (5th), dynamic UPI QR, Cash report &amp; PDFs
              </span>
            </button>

            <Link
              href="/student-login"
              className="group flex flex-col items-start rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-zinc-900/70 p-4 text-left hover:border-[#0369A1] hover:bg-white dark:hover:bg-zinc-900 transition-all"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0369A1] text-white mb-2.5">
                <GraduationCap className="h-4 w-4" />
              </span>
              <span className="text-sm font-semibold text-[#09090B] dark:text-white group-hover:text-[#0369A1] dark:group-hover:text-sky-400">
                Preview Demo: Student Portal (12th Science / 8th Std)
              </span>
              <span className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                Homework streaks, interactive exit MCQ quizzes &amp; zero financial exposure
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* Architectural Bento Grid with Interactive Mini-Previews */}
      <section id="features" className="mx-auto max-w-7xl px-4 sm:px-6 py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1D4ED8] dark:text-[#3B82F6]">
            Designed for Indian Coaching Workflows
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#09090B] dark:text-white mt-2">
            Built with Precision. Zero ERP Clutter.
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-6">
          {/* Card 1: Any Grade, Any Course */}
          <SpotlightCard className="md:col-span-3 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-[#3B82F6]">
                <Layers className="h-5 w-5" />
              </div>
              <span className="text-[11px] font-mono-num text-[#52525B] dark:text-zinc-400">
                Custom Levels[]
              </span>
            </div>
            <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
              Any Grade, Any Course
            </h3>
            <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1.5 leading-relaxed">
              Add or rename standards, streams, and exam batches anytime without code changes.
            </p>
            <div className="mt-4 rounded-xl border border-[#E4E4E7] dark:border-white/[0.06] bg-[#F9F9FB] dark:bg-zinc-900/70 p-3 flex flex-wrap gap-1.5">
              {['KG–10th Std', '12th Science', '12th Commerce', 'NEET / JEE', 'FY BCom', 'Spoken English'].map((tag) => (
                <span
                  key={tag}
                  className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-2.5 py-1 text-xs font-medium text-[#09090B] dark:text-zinc-200"
                >
                  {tag}
                </span>
              ))}
            </div>
          </SpotlightCard>

          {/* Card 2: Interactive Session Preview */}
          <SpotlightCard className="md:col-span-3 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669]">
                <CalendarCheck2 className="h-5 w-5" />
              </div>
              <div className="inline-flex rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-0.5 text-[11px]">
                {(['Morning', 'Evening'] as const).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setBentoSession(slot)}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                      bentoSession === slot
                        ? 'bg-[#1D4ED8] text-white'
                        : 'text-[#52525B] dark:text-zinc-400'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>
            <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
              Flexible Morning / Evening Check-In
            </h3>
            <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1.5">
              One student can attend Morning, Evening, or both sessions on the same day.
            </p>
            <div className="mt-4 rounded-xl border border-[#E4E4E7] dark:border-white/[0.06] bg-[#F9F9FB] dark:bg-zinc-900/70 p-3 flex items-center justify-between text-xs">
              <span className="font-medium">
                {bentoSession === 'Morning' ? 'Morning Batch · 8 Regulars + 1 Drop-In' : 'Evening Batch · 7 Regulars + 2 Drop-Ins'}
              </span>
              <span className="rounded-md bg-[#ECFDF5] dark:bg-emerald-950/60 px-2 py-0.5 font-semibold text-[#059669]">
                Morning ✓ | Evening {bentoSession === 'Evening' ? '✓' : '⏳'}
              </span>
            </div>
          </SpotlightCard>

          {/* Card 3: Zero-Fee UPI & Cash Ledger */}
          <SpotlightCard className="md:col-span-2 p-6">
            <div className="inline-flex items-center gap-2 mb-4">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 text-[#0369A1] dark:text-sky-300">
                <Smartphone className="h-4 w-4" />
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFFBEB] dark:bg-amber-950/60 text-[#B45309] dark:text-amber-300">
                <Banknote className="h-4 w-4" />
              </span>
            </div>
            <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
              Zero-Fee UPI &amp; Cash Ledger
            </h3>
            <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1.5 leading-relaxed">
              Dynamic UPI QR codes, explicit Cash vs UPI reconciliation, and free client-side PDF receipts.
            </p>
            <div className="mt-4 flex items-center gap-2 text-[11px] font-mono-num">
              <span className="rounded-full bg-[#F0F9FF] border border-[#BAE6FD] px-2.5 py-0.5 font-semibold text-[#0369A1]">
                UPI ₹5,500
              </span>
              <span className="rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-0.5 font-semibold text-[#B45309]">
                Cash ₹5,200
              </span>
            </div>
          </SpotlightCard>

          {/* Card 4: 1-Tap Free WhatsApp Alerts */}
          <SpotlightCard className="md:col-span-2 p-6">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#25D366] mb-4">
              <MessageCircle className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
              1-Tap Free WhatsApp Alerts
            </h3>
            <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1.5 leading-relaxed">
              Zero API fees. Send Absent alerts, Homework, Fee Reminders &amp; UPI/Cash confirmations.
            </p>
            <div className="mt-4 rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/40 border border-[#A7F3D0] dark:border-emerald-800/60 px-3 py-2 text-[11px] font-medium text-[#059669] dark:text-emerald-300">
              &ldquo;Received ₹1,200 in Cash · Receipt #BST-26&rdquo;
            </div>
          </SpotlightCard>

          {/* Card 5: Interactive Parent Sibling Switcher */}
          <SpotlightCard className="md:col-span-2 p-6">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800 text-[#09090B] dark:text-white mb-4">
              <Award className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
              Parent Sibling Switcher &amp; Student Portal
            </h3>
            <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1.5">
              One parent login for all children, plus optional PIN portal for exit quizzes.
            </p>
            <div className="mt-4 flex gap-1.5">
              {(['Aarav', 'Ananya'] as const).map((kid) => (
                <button
                  key={kid}
                  type="button"
                  onClick={() => setBentoSibling(kid)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    bentoSibling === kid
                      ? 'bg-[#09090B] text-white dark:bg-[#3B82F6]'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-[#52525B] dark:text-zinc-300'
                  }`}
                >
                  {kid} ({kid === 'Aarav' ? '8th' : '5th'})
                </button>
              ))}
            </div>
          </SpotlightCard>
        </div>
      </section>

      {/* Crisp Pricing Section */}
      <section
        id="pricing"
        className="bg-white dark:bg-[#121215]/50 border-y border-[#E4E4E7] dark:border-white/[0.08] py-20 px-4 sm:px-6"
      >
        <div className="mx-auto max-w-7xl">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#1D4ED8] dark:text-[#3B82F6]">
              Simple, Transparent Pricing
            </p>
            <h2 className="text-3xl sm:text-4xl font-bold text-[#09090B] dark:text-white mt-2">
              Start at ₹0. Upgrade Only When Your Class Grows.
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                name: 'Starter Free',
                price: '₹0',
                period: 'Forever',
                desc: 'Ideal for home tutors & growing batches.',
                highlight: false,
                features: [
                  'Up to 20 Active Students',
                  'Custom Levels, Sessions & Public Mini-Site',
                  'UPI QR + Cash Ledger & PDF Receipts',
                  '1-Tap Free WhatsApp Alerts',
                  'Parent Sibling Switcher & Student Portal',
                ],
              },
              {
                name: 'BatchFlow Pro',
                price: '₹399',
                period: '/ month',
                desc: 'For established tuitions & coaching classes.',
                highlight: true,
                features: [
                  'Up to 150 Active Students',
                  'Everything in Starter Free',
                  'Custom Branding & Priority PDF Exports',
                  'Unlimited Exit Quizzes & Report Cards',
                  'Automated WhatsApp API Ready',
                ],
              },
              {
                name: 'Institute Center',
                price: '₹999',
                period: '/ month',
                desc: 'Multi-stream Junior Colleges & JEE/NEET centers.',
                highlight: false,
                features: [
                  'Unlimited Active Students',
                  'Multi-Session Batch Analytics',
                  'Admission Lead CRM Pipeline',
                  'Dedicated Onboarding Support',
                  'Priority Cloud Backup',
                ],
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`relative rounded-2xl p-6 flex flex-col justify-between transition-all ${
                  plan.highlight
                    ? 'border-2 border-[#1D4ED8] dark:border-[#3B82F6] bg-white dark:bg-[#121215] shadow-editorial'
                    : 'border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#121215]/70'
                }`}
              >
                {plan.highlight && (
                  <span className="absolute -top-3 right-6 rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6] px-3 py-1 text-[11px] font-semibold text-white shadow-sm inline-flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> Most Popular
                  </span>
                )}
                <div>
                  <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                    {plan.name}
                  </h3>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">{plan.desc}</p>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="font-mono-num text-4xl font-bold text-[#09090B] dark:text-white">
                      {plan.price}
                    </span>
                    <span className="text-sm text-[#52525B] dark:text-zinc-400">{plan.period}</span>
                  </div>
                  <ul className="mt-6 space-y-2.5 text-sm text-[#52525B] dark:text-zinc-300">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/register"
                  className={`mt-8 inline-flex items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
                    plan.highlight
                      ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white'
                      : 'border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 text-[#09090B] dark:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  Get Started Free
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="px-4 sm:px-6 py-10">
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#52525B] dark:text-zinc-400">
          <div className="flex items-center gap-3">
            <ClassoraLogo size="sm" />
            <span className="hidden sm:inline">·</span>
            <span className="inline-flex items-center gap-1 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
              Strict Multi-Tenant RLS Isolation
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <Link href="/register" className="hover:text-[#09090B] dark:hover:text-white">
              Create Workspace
            </Link>
            <Link href="/login" className="hover:text-[#09090B] dark:hover:text-white">
              Tutor / Parent Login
            </Link>
            <Link href="/student-login" className="hover:text-[#09090B] dark:hover:text-white">
              Student Portal
            </Link>
            <Link href="/t/brightspark-demo" className="hover:text-[#09090B] dark:hover:text-white">
              Sample Mini-Site
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
