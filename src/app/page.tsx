'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import {
  AnimatedContent,
  ClickSpark,
  GooeyNav,
  MagicBento,
  Magnet,
  RotatingText,
  SafeHeroPattern,
  SplitText,
  type MagicBentoItem,
} from '@/components/reactbits';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';

export default function LandingPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const { ready, currentUser, activeTuition, mode, enterDemoMode, logout } = useClassora();
  const isAuthenticatedUser = ready && Boolean(currentUser) && mode !== 'demo';
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';
  const heroRef = useRef<HTMLDivElement>(null);
  const suppressScrollSpyUntilRef = useRef<number>(0);
  const [activeNavIndex, setActiveNavIndex] = useState<number>(-1);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      suppressScrollSpyUntilRef.current = Date.now() + 700;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    const sectionIds = ['portals', 'features', 'sandbox', 'pricing'];
    const baseRouterState = window.history.state;

    const handleHashIfPresent = () => {
      const rawHash = window.location.hash.replace(/^#/, '');
      if (rawHash && sectionIds.includes(rawHash)) {
        const idx = sectionIds.indexOf(rawHash);
        if (idx >= 0) setActiveNavIndex(idx);
        suppressScrollSpyUntilRef.current = Date.now() + 700;
        window.setTimeout(() => {
          document.getElementById(rawHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
        window.history.replaceState(
          window.history.state ?? baseRouterState,
          '',
          window.location.pathname + window.location.search
        );
      }
    };

    handleHashIfPresent();
    window.addEventListener('hashchange', handleHashIfPresent);

    let rafId = 0;

    const updateActiveSection = () => {
      rafId = 0;
      if (Date.now() < suppressScrollSpyUntilRef.current) return;
      const markerY = 180;
      let matched = -1;

      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
      if (atBottom) {
        setActiveNavIndex(sectionIds.length - 1);
        return;
      }

      for (let i = 0; i < sectionIds.length; i++) {
        const el = document.getElementById(sectionIds[i]);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= markerY) {
          matched = i;
        }
      }
      setActiveNavIndex(matched);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateActiveSection);
      }
    };

    updateActiveSection();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('hashchange', handleHashIfPresent);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const previewY = useTransform(scrollYProgress, [0, 1], [0, -28]);

  // Interactive Bento card attendance state
  const [bentoStudents, setBentoStudents] = useState([
    { id: '1', initials: 'A', name: 'Aarav K.', present: true },
    { id: '2', initials: 'R', name: 'Rohan P.', present: true },
    { id: '3', initials: 'P', name: 'Priya M.', present: false },
  ]);

  // Interactive Demo showcase state
  const [demoTab, setDemoTab] = useState<'attendance' | 'fees' | 'updates' | 'reports'>('attendance');
  const [showcaseRows, setShowcaseRows] = useState([
    { id: 's1', initials: 'AS', name: 'Ananya Sharma', slot: 'Morning · 10th Std', present: true },
    { id: 's2', initials: 'RK', name: 'Rohan Kapoor', slot: 'Morning · 10th Std', present: true },
    { id: 's3', initials: 'PM', name: 'Priya Mehta', slot: 'Morning · 10th Std', present: true },
    { id: 's4', initials: 'VD', name: 'Vivaan Deshmukh', slot: 'Evening · 10th Std', present: false },
  ]);

  const showcasePresentCount = showcaseRows.filter((r) => r.present).length;
  const showcasePercent = Math.round((showcasePresentCount / showcaseRows.length) * 100);
  const ringCircumference = 2 * Math.PI * 34;
  const ringDashOffset = ringCircumference * (1 - showcasePercent / 100);

  const handleDemoLaunch = (
    preset: 'tutor_brightspark' | 'tutor_vertex' | 'parent_deshmukh' | 'admin',
    targetPath: string
  ) => {
    enterDemoMode(preset);
    router.push(targetPath);
  };

  const bentoItems: MagicBentoItem[] = useMemo(
    () => [
      {
        id: 'smart-attendance',
        rowSpan: 2,
        content: (
          <div className="flex h-full flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 text-[#1D4ED8] dark:text-[#3B82F6]">
                <CalendarCheck2 className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                Smart Attendance
              </h3>
              <p className="text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                Mark Morning, Evening, or drop-in students in seconds with instant Undo &amp; automatic parent updates.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#52525B] dark:text-zinc-400">
                <span>Class 10 · Morning Batch</span>
                <span className="text-[#1D4ED8] dark:text-[#3B82F6] font-mono-num">
                  {bentoStudents.filter((s) => s.present).length}/{bentoStudents.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {bentoStudents.map((stu) => (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() =>
                      setBentoStudents((prev) =>
                        prev.map((item) =>
                          item.id === stu.id ? { ...item, present: !item.present } : item
                        )
                      )
                    }
                    className="w-full flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-2.5 py-2 text-xs hover:border-[#BAE6FD] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-medium text-[#09090B] dark:text-white">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F0F9FF] dark:bg-sky-950 text-[10px] font-bold text-[#1D4ED8] dark:text-sky-300">
                        {stu.initials}
                      </span>
                      {stu.name}
                    </span>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
                        stu.present
                          ? 'bg-[#059669] text-white'
                          : 'border border-zinc-300 dark:border-zinc-600 text-transparent'
                      }`}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ),
      },
      {
        id: 'fee-management',
        content: (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 text-[#1D4ED8] dark:text-[#3B82F6]">
                <IndianRupee className="h-5 w-5" />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-2 py-0.5 text-[10px] font-semibold text-[#0369A1] dark:text-sky-300">
                  UPI QR
                </span>
                <span className="rounded-full bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-800 px-2 py-0.5 text-[10px] font-semibold text-[#B45309] dark:text-amber-300">
                  Cash
                </span>
              </div>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
                Fee Management &amp; Arrears
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                Create fee plans, track Cash &amp; direct UPI at 0% commission, roll forward unpaid arrears, and generate branded PDF receipts.
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'parent-portal',
        content: (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 text-[#1D4ED8] dark:text-sky-300">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
                Parent Sibling Switcher
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                Keep parents informed with attendance, dynamic UPI QR codes, cash confirmations, test scores, and instant sibling switching.
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'student-portal',
        content: (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 text-[#1D4ED8] dark:text-[#3B82F6]">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
                Student Portal &amp; Exit Quizzes
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                Optional PIN-protected space for students to check homework, attempt chapter MCQ quizzes, and build streaks — zero fee data exposed.
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'whatsapp-updates',
        content: (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800/60 text-[#16A34A]">
                <WhatsAppIcon className="h-5 w-5" />
              </div>
              <span className="rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                Popular
              </span>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
                1-Tap WhatsApp Updates
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                Send absent alerts, fee reminders with queue tracking, UPI/Cash confirmations, and test marks on WhatsApp instantly at ₹0 API cost.
              </p>
            </div>
          </div>
        ),
      },
    ],
    [bentoStudents]
  );

  const navItems: { label: string; targetId: string }[] = [
    { label: 'Portals', targetId: 'portals' },
    { label: 'Features', targetId: 'features' },
    { label: 'Demo', targetId: 'sandbox' },
    { label: 'Pricing', targetId: 'pricing' },
  ];

  const pricingPlans = [
    {
      name: 'Free',
      price: '₹0',
      period: '/ month',
      desc: 'Perfect for small home tuitions & solo classes getting started.',
      cta: 'Start Free',
      highlight: false,
      features: [
        'Up to 20 active students',
        'Morning, Evening & custom sessions',
        'Zero-fee UPI QR & Cash tracking',
        '1-tap WhatsApp reminders & receipts',
        'Free public mini-website + lead form',
      ],
    },
    {
      name: 'Pro',
      price: '₹399',
      period: '/ month',
      desc: 'The best choice for growing coaching classes & academies.',
      cta: 'Start Pro',
      highlight: true,
      features: [
        'Up to 200 students & multiple batches',
        'Branded PDF receipts & report cards',
        'Parent sibling switcher + Student Portal',
        'Carry-forward arrears & MCQ quizzes',
        'Priority support & data backups',
      ],
    },
    {
      name: 'Institute',
      price: '₹999',
      period: '/ month',
      desc: 'For larger institutes, Jr. Colleges & JEE/NEET test centers.',
      cta: 'Start Institute',
      highlight: false,
      features: [
        'Unlimited students across streams',
        'Multiple batches, boards & centers',
        'Role-based multi-tenant isolation',
        'Automated WABA API upgrade ready',
        'Dedicated onboarding assistance',
      ],
    },
  ];

  const testimonials = [
    {
      quote:
        'BatchFlow has completely organized our class operations. Attendance, Cash/UPI fees, and parent WhatsApp updates take under 5 minutes now.',
      name: 'Neha Verma',
      role: 'Owner, Verma Tuition Classes',
    },
    {
      quote:
        'The 1-tap WhatsApp reminders and dynamic UPI QR are a game-changer. Parents pay on time and stop calling for pending fee totals.',
      name: 'Amit Desai',
      role: 'Director, Apex Coaching (11th–12th)',
    },
    {
      quote:
        'Clean, simple, and built for real Indian batches. Handling Morning, Evening, and NEET test batches in one place saves us hours weekly.',
      name: 'Rohit Malhotra',
      role: 'Founder, Bright Minds Academy',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] text-[#09090B] dark:text-zinc-50">
      {/* Responsive Sticky Header with React Bits GooeyNav & Active Section Scroll-Spy */}
      <header className="sticky top-0 z-40 border-b border-[#E4E4E7] dark:border-white/[0.08] bg-white/90 dark:bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3.5 sm:px-6 py-2.5">
          <Link href="/" className="shrink-0 min-w-0">
            <ClassoraLogo size="sm" subtitle="Tuition & Coaching OS" hideSubtitleOnMobile />
          </Link>

          <div className="hidden lg:flex items-center justify-center rounded-full border border-[#E4E4E7]/80 dark:border-white/[0.08] bg-[#F9F9FB]/85 dark:bg-[#121215]/90 px-1.5 py-0.5 shadow-xs">
            <GooeyNav
              items={navItems}
              activeIndex={activeNavIndex}
              onChange={(idx, item) => {
                setActiveNavIndex(idx);
                if (item.targetId) {
                  scrollToSection(item.targetId);
                }
              }}
              theme={theme === 'dark' ? 'dark' : 'light'}
              frame={false}
              size="sm"
              color={theme === 'dark' ? '#3B82F6' : '#1D4ED8'}
              activeTextColor="#FFFFFF"
              particleCount={12}
              spread={42}
              gooeyness={0.46}
              wobble={0.38}
              hoverEffect={true}
            />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <Link
              href="/contact"
              className="hidden lg:inline-flex items-center rounded-xl px-3 py-2 text-xs font-semibold text-[#52525B] dark:text-zinc-300 hover:text-[#1D4ED8] dark:hover:text-white transition-colors whitespace-nowrap"
            >
              Contact
            </Link>
            <ThemeToggle />
            {isAuthenticatedUser ? (
              <>
                <span className="hidden md:inline-flex items-center rounded-full border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-sky-300 capitalize">
                  {currentUser?.role?.replace('_', ' ')}
                </span>
                <Link
                  href={dashboardHref}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
                >
                  <span className="hidden xs:inline sm:inline">My Dashboard</span>
                  <span className="sm:hidden">Dashboard</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                  }}
                  title="Sign Out"
                  className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-2 text-xs font-semibold text-[#BE123C] dark:text-rose-400 hover:bg-[#FFF1F2] dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden sm:inline-flex items-center rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#09090B] dark:text-zinc-100 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
                >
                  Log in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
                >
                  <span>Start Free</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] text-[#09090B] dark:text-zinc-100 hover:bg-[#F0F9FF]/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Clean Responsive Mobile & Tablet Slide-Down Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="lg:hidden overflow-hidden border-t border-[#E4E4E7] dark:border-white/[0.08] bg-white/95 dark:bg-[#0B0D12]/95 backdrop-blur-xl"
            >
              <div className="mx-auto max-w-7xl px-4 py-3.5 space-y-3.5">
                <div className="grid grid-cols-2 gap-2">
                  {navItems.map((item, idx) => {
                    const isActive = activeNavIndex === idx;
                    return (
                      <button
                        key={item.targetId}
                        type="button"
                        onClick={() => {
                          setActiveNavIndex(idx);
                          setMobileMenuOpen(false);
                          window.setTimeout(() => scrollToSection(item.targetId), 60);
                        }}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold border transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-xs'
                            : 'border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 text-[#09090B] dark:text-zinc-200'
                        }`}
                      >
                        <span>{item.label}</span>
                        <ArrowRight className={`h-3.5 w-3.5 ${isActive ? 'text-white' : 'text-zinc-400'}`} />
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-[#E4E4E7] dark:border-white/[0.08] space-y-2">
                  {isAuthenticatedUser ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Link
                          href={dashboardHref}
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-2.5 text-xs font-semibold text-white"
                        >
                          Open Dashboard ({currentUser?.role?.replace('_', ' ')})
                        </Link>
                        <button
                          type="button"
                          onClick={async () => {
                            setMobileMenuOpen(false);
                            await logout();
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C] cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" /> Sign Out
                        </button>
                      </div>
                      <Link
                        href="/contact"
                        onClick={() => setMobileMenuOpen(false)}
                        className="w-full inline-flex items-center justify-center rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-[#52525B] dark:text-zinc-300"
                      >
                        Contact Us
                      </Link>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-semibold">
                        <Link
                          href="/register"
                          onClick={() => setMobileMenuOpen(false)}
                          className="rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/40 px-2 py-2 text-[#1D4ED8] dark:text-sky-300"
                        >
                          Tutor Sign Up
                        </Link>
                        <Link
                          href="/join"
                          onClick={() => setMobileMenuOpen(false)}
                          className="rounded-xl border border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/40 px-2 py-2 text-[#059669] dark:text-emerald-300"
                        >
                          Parent Join
                        </Link>
                        <Link
                          href="/student-login"
                          onClick={() => setMobileMenuOpen(false)}
                          className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-2 py-2 text-[#0369A1] dark:text-sky-300"
                        >
                          Student Login
                        </Link>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Link
                          href="/login"
                          onClick={() => setMobileMenuOpen(false)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-[#09090B] dark:text-white"
                        >
                          Log in
                        </Link>
                        <Link
                          href="/contact"
                          onClick={() => setMobileMenuOpen(false)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300"
                        >
                          Contact Us
                        </Link>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Split Hero Section matching Reference Layout */}
      <section ref={heroRef} className="relative overflow-hidden border-b border-[#E4E4E7] dark:border-white/[0.08]">
        <SafeHeroPattern />

        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 pt-12 pb-16 sm:pt-16 sm:pb-22">
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            {/* Hero Copy Column */}
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#BAE6FD] dark:border-sky-800/60 bg-[#F0F9FF] dark:bg-sky-950/60 px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300 shadow-xs">
                <GraduationCap className="h-3.5 w-3.5" />
                <span>For Tuition &amp; Coaching Classes</span>
              </div>

              <div>
                <SplitText
                  text="Less paperwork."
                  effect="rise"
                  mask={true}
                  trigger="load"
                  tag="h1"
                  textAlign="left"
                  duration={0.85}
                  className="text-4xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-[-0.03em] leading-[1.08] text-[#09090B] dark:text-white"
                />
                <span className="block text-4xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-[-0.03em] leading-[1.1] text-[#1D4ED8] dark:text-[#3B82F6]">
                  More teaching.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#52525B] dark:text-zinc-300">
                <span className="font-medium">Built for</span>
                <RotatingText
                  texts={[
                    'KG to 10th Std',
                    '11th & 12th Jr. College',
                    'JEE / NEET Batches',
                    'Home Tutors',
                  ]}
                  effect="flip"
                  highlight={true}
                  highlightColor={theme === 'dark' ? 'rgba(59, 130, 246, 0.25)' : '#F0F9FF'}
                  rotationInterval={2400}
                  mainClassName="rounded-full border border-[#BAE6FD] dark:border-sky-700/60 px-3 py-1 font-semibold text-[#1D4ED8] dark:text-sky-200"
                />
              </div>

              <p className="max-w-xl text-sm sm:text-base text-[#52525B] dark:text-zinc-300 leading-relaxed">
                Manage your students, flexible morning/evening attendance, zero-fee UPI &amp; Cash fees, homework, and parent WhatsApp communication — all in one simple, isolated multi-tenant platform.
              </p>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#09090B] dark:text-zinc-200">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" /> Save time
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" /> Zero commission
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" /> Keep parents informed
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Magnet>
                  <ClickSpark sparkColor={['#1D4ED8', '#1D4ED8', '#93C5FD']} sparkCount={10}>
                    <Link
                      href={isAuthenticatedUser ? dashboardHref : '/register'}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition-all"
                    >
                      {isAuthenticatedUser ? 'Open My Dashboard' : 'Start Free'} <ArrowRight className="h-4 w-4" />
                    </Link>
                  </ClickSpark>
                </Magnet>

                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById(isAuthenticatedUser ? 'sandbox' : 'portals')
                      ?.scrollIntoView({ behavior: 'smooth' })
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/15 bg-white dark:bg-[#121215] px-5 py-3.5 text-sm font-semibold text-[#09090B] dark:text-white hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 transition-colors shadow-xs cursor-pointer"
                >
                  {isAuthenticatedUser ? (
                    <>
                      <Play className="h-3.5 w-3.5 text-[#1D4ED8] fill-current" />
                      Try Interactive Demo
                    </>
                  ) : (
                    <>
                      <Users className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      Sign Up / Login by Role
                    </>
                  )}
                </button>
              </div>

              {isAuthenticatedUser ? (
                <div className="rounded-xl border border-[#A7F3D0] dark:border-emerald-800/70 bg-[#ECFDF5] dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs text-[#065F46] dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Signed in as <strong>{currentUser?.full_name}</strong>
                    {activeTuition ? ` · ${activeTuition.name}` : ''}
                  </span>
                  <Link href={dashboardHref} className="font-semibold underline hover:text-[#059669]">
                    Continue to workspace →
                  </Link>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-[#52525B] dark:text-zinc-400">
                    Free plan (20 students) · No credit card required · Set up in 60 seconds
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#52525B] dark:text-zinc-400">
                    <span className="font-semibold text-[#09090B] dark:text-zinc-200">Quick Portals:</span>
                    <span>
                      Tutor:{' '}
                      <Link href="/register" className="font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline">
                        Sign Up
                      </Link>
                      {' · '}
                      <Link href="/login?portal=tutor" className="font-semibold text-[#09090B] dark:text-zinc-200 hover:underline">
                        Login
                      </Link>
                    </span>
                    <span>
                      Parent:{' '}
                      <Link href="/join" className="font-semibold text-[#059669] dark:text-emerald-400 hover:underline">
                        Join Class
                      </Link>
                      {' · '}
                      <Link href="/login?portal=parent" className="font-semibold text-[#09090B] dark:text-zinc-200 hover:underline">
                        Login
                      </Link>
                    </span>
                    <span>
                      Student:{' '}
                      <Link href="/student-login" className="font-semibold text-[#0369A1] dark:text-sky-300 hover:underline">
                        ID &amp; PIN Login
                      </Link>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column — Floating Multi-Layered App Dashboard Mockup */}
            <motion.div
              style={{ y: previewY }}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-6"
            >
              <motion.div
                animate={{ y: [-4, 4, -4] }}
                transition={{ repeat: Infinity, duration: 6, ease: 'easeInOut' }}
                className="rounded-3xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] shadow-editorial overflow-hidden"
              >
                <div className="grid grid-cols-12">
                  {/* Obsidian Left Sidebar Preview */}
                  <div className="col-span-4 sm:col-span-3 bg-[#09090B] text-zinc-200 p-3.5 flex flex-col justify-between min-h-[340px]">
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 px-1">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6] text-[11px] font-bold text-white">
                          B
                        </span>
                        <span className="text-xs font-semibold text-white truncate">BatchFlow</span>
                      </div>

                      <div className="space-y-1 text-[11px]">
                        {[
                          { label: 'Dashboard', active: true, icon: <LayoutDashboard className="h-3 w-3" /> },
                          { label: 'Students', active: false, icon: <Users className="h-3 w-3" /> },
                          { label: 'Attendance', active: false, icon: <CalendarCheck2 className="h-3 w-3" /> },
                          { label: 'Fees (UPI/Cash)', active: false, icon: <IndianRupee className="h-3 w-3" /> },
                          { label: 'Homework', active: false, icon: <BookOpen className="h-3 w-3" /> },
                          { label: 'Tests & Quiz', active: false, icon: <Award className="h-3 w-3" /> },
                        ].map((row) => (
                          <div
                            key={row.label}
                            className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${
                              row.active ? 'bg-[#1D4ED8] text-white font-semibold shadow-sm' : 'text-sky-200/75'
                            }`}
                          >
                            {row.icon}
                            <span className="truncate">{row.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-lg bg-white/10 px-2 py-1.5 text-[10px] text-sky-200">
                      ₹0 Operational Cost
                    </div>
                  </div>

                  {/* Clean White Workspace Preview */}
                  <div className="col-span-8 sm:col-span-9 p-4 space-y-3.5 bg-[#F9F9FB]/60 dark:bg-[#121215]">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#09090B] dark:text-white">
                        Dashboard
                      </span>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 px-2 py-1 font-medium text-[#52525B] dark:text-zinc-300">
                          Today · Live
                        </span>
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#F0F9FF] text-[#1D4ED8] font-bold">
                          BF
                        </span>
                      </div>
                    </div>

                    {/* 4 Mini KPI Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900/70 p-2.5">
                        <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Students</p>
                        <p className="mt-1 text-base font-bold font-mono-num text-[#09090B] dark:text-white">
                          248
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900/70 p-2.5">
                        <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Attendance</p>
                        <p className="mt-1 text-base font-bold font-mono-num text-[#059669]">
                          92%
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900/70 p-2.5">
                        <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Collected</p>
                        <p className="mt-1 text-sm font-bold font-mono-num text-[#1D4ED8] dark:text-[#3B82F6]">
                          ₹3,42,000
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900/70 p-2.5">
                        <p className="text-[10px] text-[#52525B] dark:text-zinc-400">WA Alerts</p>
                        <p className="mt-1 text-base font-bold font-mono-num text-[#09090B] dark:text-white">
                          128
                        </p>
                      </div>
                    </div>

                    {/* Bottom Chart + Parent Feed */}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900/70 p-3">
                        <div className="flex items-center justify-between text-[10px] mb-2">
                          <span className="font-semibold text-[#09090B] dark:text-white">
                            Attendance Trend
                          </span>
                          <span className="text-[#1D4ED8] font-medium">Last 14 days</span>
                        </div>
                        <svg viewBox="0 0 180 65" className="w-full h-16 overflow-visible">
                          <defs>
                            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.22" />
                              <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.0" />
                            </linearGradient>
                          </defs>
                          <path
                            d="M4 50 L36 38 L68 42 L100 28 L132 30 L172 14 L172 62 L4 62 Z"
                            fill="url(#trendFill)"
                          />
                          <path
                            d="M4 50 L36 38 L68 42 L100 28 L132 30 L172 14"
                            fill="none"
                            stroke="#1D4ED8"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {[
                            [4, 50],
                            [36, 38],
                            [68, 42],
                            [100, 28],
                            [132, 30],
                            [172, 14],
                          ].map(([cx, cy], idx) => (
                            <circle
                              key={idx}
                              cx={cx}
                              cy={cy}
                              r="3.2"
                              fill="#FFFFFF"
                              stroke="#1D4ED8"
                              strokeWidth="2"
                            />
                          ))}
                        </svg>
                      </div>

                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900/70 p-3 space-y-2">
                        <p className="text-[10px] font-semibold text-[#09090B] dark:text-white">
                          Recent Parent Updates
                        </p>
                        {[
                          { label: 'Attendance alert sent', sub: '10th · Morning' },
                          { label: 'UPI receipt shared', sub: '₹1,500 · Checked' },
                          { label: 'Test marks posted', sub: 'Physics MCQ · 28/30' },
                        ].map((item) => (
                          <div key={item.label} className="flex items-center justify-between text-[10px]">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#ECFDF5] text-[#16A34A]">
                                <WhatsAppIcon className="h-2.5 w-2.5" />
                              </span>
                              <span className="truncate font-medium text-[#09090B] dark:text-zinc-200">
                                {item.label}
                              </span>
                            </span>
                            <span className="text-[#059669] font-semibold shrink-0">✓✓</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Clear Role-Based Signup & Login Directory */}
      <section id="portals" className="scroll-mt-20 py-14 sm:py-16 px-4 sm:px-6 bg-white dark:bg-[#0D0D10] border-b border-[#E4E4E7] dark:border-white/[0.08]">
        <div className="mx-auto max-w-7xl space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-3 py-1 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300">
              Choose Your Role
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#09090B] dark:text-white">
              Dedicated Sign Up &amp; Login for Every Role
            </h2>
            <p className="text-sm text-[#52525B] dark:text-zinc-400">
              Tutors create classes, Parents connect using their Tutor&apos;s Invite Code, and Students unlock learning portals with a Tutor-issued ID &amp; 4-digit PIN.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {/* Tutor Portal Card */}
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#121215] p-6 flex flex-col justify-between gap-5 shadow-xs">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 text-[#1D4ED8] dark:text-sky-300">
                    <LayoutDashboard className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-300">
                    Class Owner
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                  Tutor / Coaching Class
                </h3>
                <p className="text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                  Launch an isolated workspace for your tuition or institute. Manage students, Morning/Evening attendance, Cash &amp; zero-fee UPI fees, and WhatsApp alerts.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/register"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Tutor Sign Up
                  </Link>
                  <Link
                    href="/login?portal=tutor"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-[#09090B] dark:text-zinc-100 hover:bg-[#F0F9FF]/60 transition-colors"
                  >
                    Tutor Login
                  </Link>
                </div>
                <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
                  Includes free public mini-site &amp; Parent Invite Code.
                </p>
              </div>
            </div>

            {/* Parent Portal Card */}
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#121215] p-6 flex flex-col justify-between gap-5 shadow-xs">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 text-[#059669] dark:text-emerald-300">
                    <Users className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#059669] dark:text-emerald-300">
                    Invite Code
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                  Parent / Guardian Portal
                </h3>
                <p className="text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                  Check daily attendance, view homework photos, switch siblings under one login, pay fees directly via UPI QR or Cash, and download PDF receipts.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/join"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#09090B] hover:bg-zinc-800 dark:bg-white dark:hover:bg-zinc-200 px-3 py-2.5 text-xs font-semibold text-white dark:text-[#09090B] shadow-xs transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Parent Sign Up
                  </Link>
                  <Link
                    href="/login?portal=parent"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-[#09090B] dark:text-zinc-100 hover:bg-[#ECFDF5]/60 transition-colors"
                  >
                    Parent Login
                  </Link>
                </div>
                <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
                  Sign up using the Class Invite Code shared by your tutor.
                </p>
              </div>
            </div>

            {/* Student Portal Card */}
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-[#F9F9FB] dark:bg-[#121215] p-6 flex flex-col justify-between gap-5 shadow-xs">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 text-[#0369A1] dark:text-sky-300">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#0369A1] dark:text-sky-300">
                    ID + 4-Digit PIN
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                  Student Portal
                </h3>
                <p className="text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                  Access assigned homework, whiteboard notes, interactive MCQ exit quizzes, streaks &amp; badges, and test marks with strict zero fee visibility.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/student-login"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0369A1] hover:bg-[#075985] dark:bg-sky-600 dark:hover:bg-sky-500 px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Student Login
                  </Link>
                  <Link
                    href="/student-login?tab=access"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 px-3 py-2.5 text-xs font-semibold text-[#09090B] dark:text-zinc-100 hover:bg-[#F0F9FF]/60 transition-colors"
                  >
                    Get ID &amp; PIN
                  </Link>
                </div>
                <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
                  Student IDs &amp; PINs are issued inside your Tutor&apos;s Student tab.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bento Feature Grid using React Bits MagicBento */}
      <section id="features" className="scroll-mt-20 py-16 sm:py-20 px-4 sm:px-6 border-b border-[#E4E4E7] dark:border-white/[0.08]">
        <div className="mx-auto max-w-7xl space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-3 py-1 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300">
              Everything you need, in one place
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#09090B] dark:text-white">
              A complete management platform for coaching classes
            </h2>
            <p className="text-sm text-[#52525B] dark:text-zinc-400">
              Built for KG–10th home tutors, 11th–12th Jr. Colleges, JEE/NEET coaching institutes, and college courses.
            </p>
          </div>

          <MagicBento
            items={bentoItems}
            columns={3}
            rowHeight={220}
            gap={18}
            radius={20}
            theme={theme === 'dark' ? 'dark' : 'light'}
            glowColor="29, 78, 216"
            enableSpotlight={true}
            enableBorderGlow={true}
            clickEffect={true}
            enableTilt={false}
          />
        </div>
      </section>

      {/* Any Level Multi-Tenant Showcase Strip */}
      <section id="solutions" className="py-12 px-4 sm:px-6 bg-white dark:bg-[#121215]/60 border-b border-[#E4E4E7] dark:border-white/[0.08]">
        <div className="mx-auto max-w-7xl flex flex-col lg:flex-row items-center justify-between gap-6">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-[#3B82F6]">
              Customizable Per Tenant · Dynamic Levels
            </p>
            <h3 className="text-xl font-bold text-[#09090B] dark:text-white">
              Zero hardcoded grades — adapt BatchFlow to your exact batches
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              'KG – 10th Std (SSC / CBSE / ICSE)',
              '11th & 12th Science / Commerce / Arts',
              'JEE / NEET / MHT-CET',
              'FY / SY / TY BCom & BSc IT',
              'Spoken English & Skills',
            ].map((badge) => (
              <span
                key={badge}
                className="rounded-xl border border-[#BAE6FD] dark:border-sky-800/60 bg-[#F0F9FF]/70 dark:bg-sky-950/40 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-sky-200"
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Interactive Demo & Live Sandbox Showcase matching Reference Layout */}
      <section id="sandbox" className="scroll-mt-20 py-16 sm:py-20 px-4 sm:px-6 border-b border-[#E4E4E7] dark:border-white/[0.08]">
        <div className="mx-auto max-w-7xl">
          <div className="rounded-3xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-6 sm:p-10 shadow-editorial grid gap-10 lg:grid-cols-12 items-center">
            {/* Left Copy & Real Role Switchers */}
            <div className="lg:col-span-5 space-y-5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-3 py-1 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300">
                <Sparkles className="h-3.5 w-3.5" /> Try BatchFlow
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#09090B] dark:text-white leading-tight">
                Explore the platform in an interactive demo
              </h2>
              <p className="text-sm text-[#52525B] dark:text-zinc-400 leading-relaxed">
                Test isolated multi-tenant workspaces using completely fictional demo data — mark attendance, record Cash vs. UPI fees, generate PDF receipts, and test the sibling switcher without creating an account.
              </p>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <ClickSpark sparkColor={['#1D4ED8', '#1D4ED8']} sparkCount={8}>
                  <button
                    type="button"
                    onClick={() => handleDemoLaunch('tutor_brightspark', '/tutor')}
                    className="w-full flex items-center justify-between rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] px-4 py-3 text-left text-xs font-semibold text-white shadow-sm hover:opacity-95 transition cursor-pointer"
                  >
                    <span>
                      BrightSpark Tuition
                      <span className="block text-[10px] font-normal text-sky-100">
                        School Tutor (KG–10th)
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                </ClickSpark>

                <button
                  type="button"
                  onClick={() => handleDemoLaunch('tutor_vertex', '/tutor')}
                  className="w-full flex items-center justify-between rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF]/70 dark:bg-sky-950/40 px-4 py-3 text-left text-xs font-semibold text-[#1D4ED8] dark:text-sky-200 hover:bg-[#F0F9FF] transition cursor-pointer"
                >
                  <span>
                    Vertex Scholars
                    <span className="block text-[10px] font-normal text-[#52525B] dark:text-zinc-400">
                      11th–12th &amp; NEET Tutor
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDemoLaunch('parent_deshmukh', '/parent')}
                  className="w-full flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-4 py-3 text-left text-xs font-semibold text-[#09090B] dark:text-white hover:border-[#1D4ED8] transition cursor-pointer"
                >
                  <span>
                    Parent Portal
                    <span className="block text-[10px] font-normal text-[#52525B] dark:text-zinc-400">
                      2 Siblings + UPI / Cash
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
                </button>

                <Link
                  href="/student-login"
                  className="w-full flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-4 py-3 text-left text-xs font-semibold text-[#09090B] dark:text-white hover:border-[#1D4ED8] transition"
                >
                  <span>
                    Student Portal
                    <span className="block text-[10px] font-normal text-[#52525B] dark:text-zinc-400">
                      12th Sci / 8th Std Quizzes
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
                </Link>
              </div>
            </div>

            {/* Right Interactive Preview Widget matching Reference */}
            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-950/70 p-4 sm:p-5 grid gap-4 sm:grid-cols-12">
                {/* Mini Left Tab Rail */}
                <div className="sm:col-span-3 flex sm:flex-col gap-1.5 overflow-x-auto">
                  {[
                    { key: 'attendance' as const, label: 'Attendance', icon: <CalendarCheck2 className="h-3.5 w-3.5" /> },
                    { key: 'fees' as const, label: 'Fees', icon: <IndianRupee className="h-3.5 w-3.5" /> },
                    { key: 'updates' as const, label: 'WhatsApp', icon: <WhatsAppIcon className="h-3.5 w-3.5" /> },
                    { key: 'reports' as const, label: 'Reports', icon: <BarChart3 className="h-3.5 w-3.5" /> },
                  ].map((tabItem) => (
                    <button
                      key={tabItem.key}
                      type="button"
                      onClick={() => setDemoTab(tabItem.key)}
                      className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        demoTab === tabItem.key
                          ? 'bg-[#F0F9FF] dark:bg-sky-950/80 text-[#1D4ED8] dark:text-sky-200 border border-[#BAE6FD] dark:border-sky-700'
                          : 'text-[#52525B] dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-900'
                      }`}
                    >
                      {tabItem.icon}
                      <span>{tabItem.label}</span>
                    </button>
                  ))}
                </div>

                {/* Middle Content + Right Radial Gauge */}
                <div className="sm:col-span-9 rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-4 space-y-4">
                  {demoTab === 'attendance' && (
                    <div className="grid gap-4 sm:grid-cols-12 items-center">
                      <div className="sm:col-span-8 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-[#09090B] dark:text-white">
                            Click any row to toggle attendance
                          </p>
                          <span className="rounded-md bg-[#F0F9FF] dark:bg-sky-950 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8] dark:text-sky-300">
                            Morning Batch
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {showcaseRows.map((row) => (
                            <button
                              key={row.id}
                              type="button"
                              onClick={() =>
                                setShowcaseRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, present: !r.present } : r
                                  )
                                )
                              }
                              className="w-full flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 text-left text-xs hover:border-[#BAE6FD] transition cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F0F9FF] dark:bg-sky-950 text-[10px] font-bold text-[#1D4ED8]">
                                  {row.initials}
                                </span>
                                <span className="font-medium text-[#09090B] dark:text-white truncate">
                                  {row.name}
                                </span>
                              </div>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                                  row.present
                                    ? 'bg-[#ECFDF5] text-[#059669]'
                                    : 'bg-[#FFF1F2] text-[#BE123C]'
                                }`}
                              >
                                {row.present ? 'Present' : 'Absent'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="sm:col-span-4 flex flex-col items-center justify-center rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/70 p-4">
                        <div className="relative h-24 w-24 flex items-center justify-center">
                          <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90">
                            <circle
                              cx="40"
                              cy="40"
                              r="34"
                              fill="none"
                              stroke="#E4E4E7"
                              strokeWidth="7"
                              className="dark:stroke-zinc-800"
                            />
                            <motion.circle
                              cx="40"
                              cy="40"
                              r="34"
                              fill="none"
                              stroke="#1D4ED8"
                              strokeWidth="7"
                              strokeLinecap="round"
                              strokeDasharray={ringCircumference}
                              animate={{ strokeDashoffset: ringDashOffset }}
                              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
                            />
                          </svg>
                          <span className="absolute font-mono-num text-lg font-bold text-[#09090B] dark:text-white">
                            {showcasePercent}%
                          </span>
                        </div>
                        <p className="mt-2 text-xs font-semibold text-[#09090B] dark:text-white">
                          Attendance
                        </p>
                        <p className="text-[10px] text-[#52525B] dark:text-zinc-400">
                          {showcasePresentCount} of {showcaseRows.length} present
                        </p>
                      </div>
                    </div>
                  )}

                  {demoTab === 'fees' && (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-[#09090B] dark:text-white">
                        Zero-Fee UPI QR + Cash Ledger Preview
                      </p>
                      {[
                        { name: 'Aarav Deshmukh', mode: 'UPI · 4821', status: 'Paid', amount: '₹1,500' },
                        { name: 'Riya Sharma', mode: 'Cash · Pickup Note', status: 'Paid', amount: '₹1,800' },
                        { name: 'Kabir Verma', mode: 'Previous Arrears + Dec', status: 'Unpaid', amount: '₹3,000' },
                      ].map((row) => (
                        <div
                          key={row.name}
                          className="flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[#09090B] dark:text-white">{row.name}</p>
                            <p className="text-[11px] text-[#52525B] dark:text-zinc-400">{row.mode}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono-num font-bold text-[#09090B] dark:text-white">{row.amount}</p>
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                row.status === 'Paid'
                                  ? 'bg-[#ECFDF5] text-[#059669]'
                                  : 'bg-[#FFF1F2] text-[#BE123C]'
                              }`}
                            >
                              {row.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {demoTab === 'updates' && (
                    <div className="space-y-2.5 text-xs">
                      <p className="font-semibold text-[#09090B] dark:text-white">
                        Pre-formatted WhatsApp Queue (₹0 API cost)
                      </p>
                      <div className="rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/40 border border-[#A7F3D0] dark:border-emerald-800 p-3 text-[#065F46] dark:text-emerald-200 space-y-1">
                        <p className="font-semibold">*Fee Reminder — BrightSpark Tuition*</p>
                        <p>
                          Dear Parent, tuition fee for *Kabir Verma* (10th Std) is pending: *₹3,000* (includes ₹1,500 previous arrears). Pay via UPI ID: brightspark.demo@okaxis or Cash.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDemoLaunch('tutor_brightspark', '/tutor/fees')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" /> Open Full Fee Queue in Sandbox
                      </button>
                    </div>
                  )}

                  {demoTab === 'reports' && (
                    <div className="space-y-3 text-xs">
                      <p className="font-semibold text-[#09090B] dark:text-white">
                        Client-Side Branded PDF Report Cards &amp; Receipts
                      </p>
                      <p className="text-[#52525B] dark:text-zinc-400">
                        Instant downloads with zero server costs — displays attendance %, subject marks table, Cash vs. UPI mode, and UTR last 4 digits.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleDemoLaunch('tutor_vertex', '/tutor/tests')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" /> Try PDF Report Card in Sandbox
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing Section wrapped in React Bits AnimatedContent */}
      <section id="pricing" className="scroll-mt-20 py-16 sm:py-20 px-4 sm:px-6 border-b border-[#E4E4E7] dark:border-white/[0.08]">
        <div className="mx-auto max-w-6xl space-y-10">
          <div className="text-center space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-3 py-1 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300">
              Simple, transparent pricing
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#09090B] dark:text-white">
              Choose a plan that fits your class
            </h2>
            <p className="text-sm text-[#52525B] dark:text-zinc-400">
              Start free with zero payment gateway deductions — upgrade only as your batches grow.
            </p>
          </div>

          <AnimatedContent
            className="grid gap-6 lg:grid-cols-3"
            stagger={0.06}
            distance={24}
            threshold={0.05}
          >
            {pricingPlans.map((plan) => (
              <div
                key={plan.name}
                className={`relative rounded-2xl p-6 sm:p-7 flex flex-col justify-between transition-all ${
                  plan.highlight
                    ? 'border-2 border-[#1D4ED8] dark:border-[#3B82F6] bg-white dark:bg-[#121215] shadow-editorial'
                    : 'border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215]/80 shadow-editorial'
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
                  <div className="mt-5 flex items-baseline gap-1">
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
                  className={`mt-8 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-sm font-semibold transition-all ${
                    plan.highlight
                      ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white shadow-sm hover:opacity-95'
                      : 'border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 text-[#09090B] dark:text-white hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span>{plan.cta}</span>
                  {plan.highlight && <ArrowRight className="h-4 w-4" />}
                </Link>
              </div>
            ))}
          </AnimatedContent>
        </div>
      </section>

      {/* Testimonials Section wrapped in React Bits AnimatedContent */}
      <section id="testimonials" className="py-16 sm:py-20 px-4 sm:px-6 border-b border-[#E4E4E7] dark:border-white/[0.08]">
        <div className="mx-auto max-w-7xl grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-4 space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-3 py-1 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300">
              Trusted by coaching classes
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#09090B] dark:text-white leading-tight">
              Loved by teachers and institute owners
            </h2>
            <p className="text-sm text-[#52525B] dark:text-zinc-400">
              Tutors across school tuitions, Jr. Colleges, and test academies run daily batches effortlessly on BatchFlow.
            </p>
          </div>

          <AnimatedContent
            className="lg:col-span-8 grid gap-4 sm:grid-cols-3"
            stagger={0.06}
            distance={24}
            threshold={0.05}
          >
            {testimonials.map((t) => (
              <div
                key={t.name}
                className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <span className="text-2xl font-serif leading-none text-[#1D4ED8]/40">“</span>
                  <p className="text-xs leading-relaxed text-[#52525B] dark:text-zinc-300">
                    {t.quote}
                  </p>
                </div>
                <div className="pt-3 border-t border-zinc-100 dark:border-white/[0.06]">
                  <p className="text-xs font-semibold text-[#09090B] dark:text-white">{t.name}</p>
                  <p className="text-[11px] text-[#52525B] dark:text-zinc-400">{t.role}</p>
                  <div className="mt-1 flex items-center gap-0.5 text-amber-400">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star key={star} className="h-3 w-3 fill-current" />
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </AnimatedContent>
        </div>
      </section>

      {/* Bottom Solid Obsidian CTA Banner */}
      <section className="bg-[#09090B] dark:bg-[#121215] border-t border-zinc-800 py-16 px-4 sm:px-6 text-white">
        <div className="mx-auto max-w-4xl text-center space-y-5">
          <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">
            Ready to simplify your class management?
          </h2>
          <p className="text-sm sm:text-base text-zinc-300 max-w-2xl mx-auto">
            Start using BatchFlow today — clean, multi-tenant, zero commission fees, and built for modern Indian tuition &amp; coaching institutes.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Magnet>
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-[#09090B] shadow-md hover:bg-zinc-100 transition-colors"
              >
                Start Free <ArrowRight className="h-4 w-4" />
              </Link>
            </Magnet>
            <button
              type="button"
              onClick={() => handleDemoLaunch('tutor_brightspark', '/tutor')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
            >
              <Clock className="h-4 w-4" /> Explore Live Demo
            </button>
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="bg-white dark:bg-[#09090B] border-t border-[#E4E4E7] dark:border-white/[0.08] px-4 sm:px-6 py-8">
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
            <Link href="/register" className="hover:text-[#1D4ED8] dark:hover:text-white">
              Tutor Sign Up
            </Link>
            <Link href="/join" className="hover:text-[#1D4ED8] dark:hover:text-white">
              Parent Join (Invite Code)
            </Link>
            <Link href="/login" className="hover:text-[#1D4ED8] dark:hover:text-white">
              Tutor / Parent Login
            </Link>
            <Link href="/student-login" className="hover:text-[#1D4ED8] dark:hover:text-white">
              Student Login (ID &amp; PIN)
            </Link>
            <Link href="/contact" className="hover:text-[#1D4ED8] dark:hover:text-white font-semibold">
              Contact Us
            </Link>
            <Link href="/t/brightspark-demo" className="hover:text-[#1D4ED8] dark:hover:text-white">
              BrightSpark Mini-Site
            </Link>
            <button
              type="button"
              onClick={() => handleDemoLaunch('admin', '/admin')}
              className="hover:text-[#1D4ED8] dark:hover:text-white cursor-pointer"
            >
              Admin Demo
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
