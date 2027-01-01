'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import Lenis from 'lenis';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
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
  Lock,
  LogOut,
  Menu,
  Plus,
  Star,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { ClickSpark, GooeyNav, Magnet, PixelCard } from '@/components/reactbits';
import { AscendBookCanvas } from '@/components/home/AscendBookCanvas';
import { HandwritingHeroTitle } from '@/components/home/HandwritingHeroTitle';
import { HomeFlipbookPreloader } from '@/components/home/HomeFlipbookPreloader';
import { RubyMobileDrawer, type MobileNavEntry } from '@/components/home/RubyMobileDrawer';
import { ScrollTaglineReveal } from '@/components/home/ScrollTaglineReveal';
import { OdometerNumber } from '@/components/ui/OdometerNumber';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { HOME_FAQS } from '@/lib/seo';

type PortalTab = 'tutor' | 'parent' | 'student';

const PORTAL_CAPABILITIES = [
  {
    role: 'Tutor Portal',
    title: 'One Tap Sessions & QR Check In',
    desc: 'Mark Morning, Evening, and custom batches with a five second undo window, holiday calendar auto skip, and automatic end of day absent checks.',
    icon: CalendarCheck2,
    tone: 'ruby' as const,
  },
  {
    role: 'Tutor Portal',
    title: 'Zero Commission UPI & Fee Ledger',
    desc: 'Accept direct UPI payments straight to your coaching QR at zero fee cut. Track monthly pending dues and send one tap WhatsApp reminders.',
    icon: IndianRupee,
    tone: 'ruby' as const,
  },
  {
    role: 'Parent Portal',
    title: 'Live Attendance & Sibling View',
    desc: 'Parents sign in securely with mobile credentials, switch across linked siblings cleanly, check daily presence rate, and read priority tutor notes.',
    icon: Users,
    tone: 'emerald' as const,
  },
  {
    role: 'Parent Portal',
    title: 'Fee Clarity & PDF Report Cards',
    desc: 'View exact monthly pending dues, download branded PDF receipts immediately, and export custom date range academic report cards.',
    icon: FileText,
    tone: 'emerald' as const,
  },
  {
    role: 'Student Portal',
    title: 'PIN Login, Homework & MCQ Quizzes',
    desc: 'Students sign in via Student ID and four digit PIN with zero fee visibility, submit notebook pages, and take reload safe timed quizzes.',
    icon: BookOpen,
    tone: 'amber' as const,
  },
  {
    role: 'Student Portal',
    title: 'Stars, Streaks, Notes & Awards',
    desc: 'Earn stars and XP milestones on tutor approved work, inspect certificates on the achievement shelf, and revise from the Notes Vault.',
    icon: Award,
    tone: 'amber' as const,
  },
];

const SHOWCASE_CONFIG: Record<
  PortalTab,
  {
    eyebrow: string;
    heading: string;
    summary: string;
    points: string[];
    primaryHref: string;
    primaryLabel: string;
    bars: number[];
    chartTitle: string;
    chartBadge: string;
    rows: { label: string; pct: number }[];
  }
> = {
  tutor: {
    eyebrow: 'Tutor Command',
    heading: 'Run every batch, fee ledger, and review from one desk',
    summary:
      'Replace paper attendance books and manual payment chasing. Tutors mark presence in seconds, review multi page homework photos, host timed quizzes, and delegate safely to assistant teachers.',
    points: [
      'Morning and Evening attendance with automatic EOD safety check',
      'Monthly fee ledger, installment plans, and WhatsApp reminder queue',
      'Approve homework for stars, grade tests, issue certificates, and share notes',
    ],
    primaryHref: '/register',
    primaryLabel: 'Start Tutor Workspace',
    bars: [62, 88, 54, 95, 74, 84, 75],
    chartTitle: 'Batch Collections & Turnout',
    chartBadge: 'Live Roll',
    rows: [
      { label: 'Morning Batch Present', pct: 94 },
      { label: 'UPI Dues Cleared', pct: 86 },
      { label: 'Homework Approved', pct: 78 },
      { label: 'Parent Alerts Read', pct: 91 },
    ],
  },
  parent: {
    eyebrow: 'Parent Transparency',
    heading: 'See daily class attendance, marks, and clear fee receipts',
    summary:
      'Tutors issue Parent Logins directly during student enrollment. Families sign in with their mobile number and six digit passcode to monitor attendance trends, notices, approved work streaks, and downloadable PDFs.',
    points: [
      'Switch between linked siblings under one parent mobile number',
      'Inspect pending months, direct UPI QR details, and instant receipts',
      'Download custom academic report cards and view certificate awards',
    ],
    primaryHref: '/login?portal=parent',
    primaryLabel: 'Parent Mobile Login',
    bars: [88, 92, 84, 96, 90, 95, 98],
    chartTitle: 'Ananya Sharma · Weekly Report',
    chartBadge: 'Parent View',
    rows: [
      { label: 'Monthly Presence', pct: 95 },
      { label: 'Homework On Time', pct: 89 },
      { label: 'Unit Test Average', pct: 84 },
      { label: 'Fees Settled via UPI', pct: 100 },
    ],
  },
  student: {
    eyebrow: 'Student Focus',
    heading: 'A quiet study portal unlocked with Student ID & PIN',
    summary:
      'Students focus strictly on learning by uploading notebook homework pages, attempting timed quizzes safely across reloads, revising Notes Vault PDFs, and collecting stars and certificates.',
    points: [
      'Strict zero fee visibility so students see only study work',
      'Upload homework pages with notes and resubmit if flagged',
      'Track stars, streak count, XP progress, and award certificates',
    ],
    primaryHref: '/student-login',
    primaryLabel: 'Student PIN Login',
    bars: [58, 72, 68, 86, 82, 91, 96],
    chartTitle: 'Learning XP & Quiz Velocity',
    chartBadge: 'PIN Protected',
    rows: [
      { label: 'Homework Streaks', pct: 92 },
      { label: 'Physics Exit Quiz', pct: 95 },
      { label: 'Notes Vault Studied', pct: 80 },
      { label: 'Level 4 Star Progress', pct: 76 },
    ],
  },
};

const PRICING_PLANS = [
  {
    name: 'Free',
    priceValue: 0,
    period: '/ month',
    desc: 'For solo tutors and home classes moving off paper registers.',
    cta: 'Start Free',
    highlight: false,
    features: [
      'Up to 20 active students',
      'Morning, Evening, and custom sessions',
      'Zero commission UPI QR and Cash ledger',
      'Tutor issued Parent Mobile and Student PIN portals',
      'Public class website and inquiry form',
    ],
  },
  {
    name: 'Pro',
    priceValue: 399,
    period: '/ month',
    desc: 'Built for growing coaching classes and active academies.',
    cta: 'Start Pro',
    highlight: true,
    features: [
      'Up to 200 students across batches',
      'Branded PDF receipts and report cards',
      'Parent sibling switcher and live chat',
      'Timed MCQ exit quizzes and certificates',
      'Carry forward arrears and expense book',
    ],
  },
  {
    name: 'Institute',
    priceValue: 999,
    period: '/ month',
    desc: 'For larger institutes, Jr. Colleges, and test prep centers.',
    cta: 'Start Institute',
    highlight: false,
    features: [
      'Unlimited students and streams',
      'Multiple assistant teacher role permissions',
      'QR door check in and holiday calendar',
      'Isolated tenant Row Level Security',
      'Priority onboarding and data migration support',
    ],
  },
];

// Degressive wave delays (no uniform metronome delays per choreography principles)
const CAPABILITY_DELAYS = [0, 85, 155, 55, 130, 195];

export function HomeAscendClient() {
  const { theme } = useTheme();
  const { ready, currentUser, logout } = useClassora();
  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  const rootRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const [currentYear, setCurrentYear] = useState(2026);
  const [activeNavIndex, setActiveNavIndex] = useState(0);
  const [activePortalTab, setActivePortalTab] = useState<PortalTab>('tutor');
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);
  const [attendanceRows, setAttendanceRows] = useState([
    { id: 's1', initials: 'AS', name: 'Ananya Sharma', slot: '10th · Morning', present: true },
    { id: 's2', initials: 'RK', name: 'Rohan Kapoor', slot: '10th · Morning', present: true },
    { id: 's3', initials: 'PM', name: 'Priya Mehta', slot: '12th · Evening', present: true },
    { id: 's4', initials: 'VD', name: 'Vivaan Deshmukh', slot: '10th · Evening', present: false },
  ]);

  const lenisRef = useRef<Lenis | null>(null);
  const suppressSpyUntilRef = useRef<number>(0);

  const navItems = useMemo(
    () => [
      { label: 'Overview', targetId: 'top' },
      { label: 'Portals', targetId: 'features' },
      { label: 'Showcase', targetId: 'showcase' },
      { label: 'Pricing', targetId: 'pricing' },
    ],
    []
  );

  const scrollToSection = useCallback(
    (sectionId: string) => {
      const cleanId = sectionId.replace(/^#/, '');
      const idx = navItems.findIndex((item) => item.targetId === cleanId);
      if (idx >= 0) setActiveNavIndex(idx);
      suppressSpyUntilRef.current = Date.now() + 750;

      if (cleanId === 'top') {
        if (lenisRef.current) {
          lenisRef.current.scrollTo(0);
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      const el = document.getElementById(cleanId);
      if (el) {
        if (lenisRef.current) {
          lenisRef.current.scrollTo(el, { offset: -72 });
        } else {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [navItems]
  );

  // Lenis Smooth Scroll + Staggered IntersectionObserver Reveal + rAF Scroll Progress & Spy
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const revealNodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (reduced) {
      revealNodes.forEach((node) => node.classList.add('is-visible'));
    }

    let lenis: Lenis | null = null;
    let lenisRaf = 0;

    if (!reduced) {
      lenis = new Lenis({
        duration: 0.85,
        easing: (t) => 1 - Math.pow(1 - t, 3),
        smoothWheel: true,
        wheelMultiplier: 1.0,
        touchMultiplier: 1.25,
      });
      lenisRef.current = lenis;

      const raf = (time: number) => {
        lenis?.raf(time);
        lenisRaf = window.requestAnimationFrame(raf);
      };
      lenisRaf = window.requestAnimationFrame(raf);
    }

    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );

    if (!reduced) {
      revealNodes.forEach((node) => revealObserver.observe(node));
    }

    const spyIds = ['top', 'features', 'showcase', 'pricing'];
    let sectionTops: number[] = [];
    let cachedDocHeight = document.documentElement.scrollHeight;
    let cachedWinHeight = window.innerHeight;

    const measureSpy = () => {
      cachedDocHeight = document.documentElement.scrollHeight;
      cachedWinHeight = window.innerHeight;
      const scrollY = window.scrollY;
      sectionTops = spyIds.map((id, idx) => {
        if (idx === 0) return 0;
        const el = document.getElementById(id);
        return el ? el.getBoundingClientRect().top + scrollY : Infinity;
      });
    };
    measureSpy();
    const spyResizeObserver = new ResizeObserver(() => measureSpy());
    spyResizeObserver.observe(document.documentElement);

    const handleHashIfPresent = () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (hash && spyIds.includes(hash)) {
        const idx = spyIds.indexOf(hash);
        if (idx >= 0) setActiveNavIndex(idx);
        suppressSpyUntilRef.current = Date.now() + 750;
        window.setTimeout(() => {
          const targetEl = document.getElementById(hash);
          if (targetEl) {
            if (lenisRef.current) {
              lenisRef.current.scrollTo(targetEl, { offset: -72 });
            } else {
              targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }
        }, 80);
        window.history.replaceState(
          window.history.state,
          '',
          window.location.pathname + window.location.search
        );
      }
    };

    handleHashIfPresent();
    window.addEventListener('hashchange', handleHashIfPresent);

    let spyRaf = 0;
    const updateScrollState = () => {
      spyRaf = 0;
      const y = window.scrollY;
      const maxScroll = Math.max(1, cachedDocHeight - cachedWinHeight);
      const scrollProgress = Math.max(0, Math.min(1, y / maxScroll));
      progressBarRef.current?.style.setProperty('--scroll-progress', scrollProgress.toFixed(4));

      if (Date.now() < suppressSpyUntilRef.current) return;
      const atBottom = cachedWinHeight + y >= cachedDocHeight - 40;
      if (atBottom) {
        setActiveNavIndex((prev) => (prev === spyIds.length - 1 ? prev : spyIds.length - 1));
        return;
      }
      let matched = 0;
      for (let i = 1; i < sectionTops.length; i++) {
        if (sectionTops[i] - y <= 260) {
          matched = i;
        }
      }
      setActiveNavIndex((prev) => (prev === matched ? prev : matched));
    };

    updateScrollState();
    const onScroll = () => {
      if (!spyRaf) spyRaf = window.requestAnimationFrame(updateScrollState);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measureSpy, { passive: true });

    return () => {
      if (lenisRaf) window.cancelAnimationFrame(lenisRaf);
      if (spyRaf) window.cancelAnimationFrame(spyRaf);
      lenis?.destroy();
      lenisRef.current = null;
      revealObserver.disconnect();
      spyResizeObserver.disconnect();
      window.removeEventListener('hashchange', handleHashIfPresent);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measureSpy);
    };
  }, []);

  const activeShowcase = SHOWCASE_CONFIG[activePortalTab];
  const presentCount = attendanceRows.filter((r) => r.present).length;
  const presentPercent = Math.round((presentCount / attendanceRows.length) * 100);
  const dynamicBars = useMemo(() => {
    if (activePortalTab !== 'tutor') return activeShowcase.bars;
    return [...activeShowcase.bars.slice(0, -1), Math.max(18, presentPercent)];
  }, [activePortalTab, activeShowcase.bars, presentPercent]);

  useEffect(() => {
    setCurrentYear(new Date().getFullYear());
  }, []);

  const mobileNavEntries: MobileNavEntry[] = useMemo(
    () => [
      {
        id: 'top',
        label: 'Overview',
        caption: 'WebGL register & Hero highlights',
        active: activeNavIndex === 0,
        onSelect: () => scrollToSection('top'),
      },
      {
        id: 'features',
        label: 'Portals & Roles',
        caption: 'Tutor, Parent Mobile & Student PIN capabilities',
        active: activeNavIndex === 1,
        onSelect: () => scrollToSection('features'),
      },
      {
        id: 'showcase',
        label: 'Live Showcase',
        caption: 'Switch portals & preview live roll calls',
        active: activeNavIndex === 2,
        onSelect: () => scrollToSection('showcase'),
      },
      {
        id: 'pricing',
        label: 'Plans & Pricing',
        caption: 'Free tier, Pro & Coaching Institute plans',
        active: activeNavIndex === 3,
        onSelect: () => scrollToSection('pricing'),
      },
      {
        id: 'contact',
        label: 'Contact Support',
        caption: 'Direct founder email & WhatsApp helpdesk',
        href: '/contact',
      },
    ],
    [activeNavIndex, scrollToSection]
  );

  return (
    <MotionConfig reducedMotion="user">
      <div
        id="top"
        ref={rootRef}
        className="home-ascend relative min-h-screen overflow-x-clip bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4]"
      >
        <HomeFlipbookPreloader onComplete={() => setBootReady(true)} />
        <StudioCursor isDark={theme === 'dark'} accent="ruby" />

        {/* Fixed Full-Viewport WebGL Hero Real 3D Open-to-Closed-to-Open Book */}
        <AscendBookCanvas isDark={theme === 'dark'} />

        <div className="ascend-page">
          {/* ================================================================
              FIXED TOP NAVBAR + SCROLL-LINKED READING SPINE
             ================================================================ */}
          <header className="fixed top-0 left-0 right-0 z-50 border-b border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/95 dark:bg-[#0E0307]/95 backdrop-blur-xl shadow-xs">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-2.5">
              <Link href="/" className="shrink-0 min-w-0" data-cursor="cta">
                <ClassoraLogo
                  size="sm"
                  variant="ruby"
                  subtitle="Tuition & Coaching OS"
                  hideSubtitleOnMobile
                  className="origin-left scale-[0.88] sm:scale-100"
                />
              </Link>

              <div className="hidden lg:flex items-center justify-center rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/85 dark:bg-[#260912]/85 px-1.5 py-0.5 shadow-xs backdrop-blur-md">
                <GooeyNav
                  items={navItems}
                  activeIndex={activeNavIndex}
                  onChange={(idx, item) => {
                    setActiveNavIndex(idx);
                    if (item.targetId) scrollToSection(item.targetId);
                  }}
                  theme={theme === 'dark' ? 'dark' : 'light'}
                  frame={false}
                  size="sm"
                  color={theme === 'dark' ? '#E11D48' : '#BE123C'}
                  activeTextColor="#FFFFFF"
                  colors={['#BE123C', '#E11D48', '#FB7185', '#FDA4AF']}
                  particleCount={12}
                  spread={42}
                  gooeyness={0.46}
                  wobble={0.38}
                  hoverEffect={true}
                />
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <Link
                  href="/contact"
                  data-cursor="cta"
                  className="hidden lg:inline-flex items-center rounded-xl px-3.5 py-2 button-xsm text-[#52343D] dark:text-rose-200/85 hover:text-[#BE123C] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10 active:scale-[0.96] transition-all whitespace-nowrap"
                >
                  Contact
                </Link>

                <ThemeToggle variant="ruby" className="origin-right scale-[0.88] sm:scale-100" />

                {isAuthenticatedUser ? (
                  <>
                    <span className="hidden md:inline-flex items-center caption-4 text-[#BE123C] dark:text-rose-300 capitalize px-1.5">
                      {currentUser?.role?.replace('_', ' ')}
                    </span>
                    <Link
                      href={dashboardHref}
                      data-cursor="flame"
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 button-sm text-white shadow-sm active:scale-[0.96] transition-all whitespace-nowrap"
                    >
                      <span>My Dashboard</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      data-cursor="cta"
                      onClick={async () => {
                        await logout();
                      }}
                      title="Sign Out"
                      className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] px-3.5 py-2 button-xsm text-[#BE123C] dark:text-rose-300 hover:bg-white dark:hover:bg-rose-950/80 active:scale-[0.96] transition-all cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      data-cursor="cta"
                      className="hidden sm:inline-flex items-center rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] px-4 py-2 button-sm text-[#1B0D11] dark:text-rose-50 hover:bg-white dark:hover:bg-[#350D1A] active:scale-[0.96] transition-all whitespace-nowrap"
                    >
                      Log in
                    </Link>
                    <Link
                      href="/register"
                      data-cursor="flame"
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 button-sm text-white shadow-sm active:scale-[0.96] transition-all whitespace-nowrap"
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
                  className="lg:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] text-[#1B0D11] dark:text-rose-50 active:scale-[0.96] transition-all cursor-pointer"
                >
                  {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </div>
            {/* Scroll-linked progress hairline */}
            <div ref={progressBarRef} className="asc-scroll-progress" aria-hidden="true" />
          </header>

          <div className="h-[57px] sm:h-[61px] shrink-0" aria-hidden="true" />

          <RubyMobileDrawer
            open={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
            navEntries={mobileNavEntries}
            isAuthenticatedUser={isAuthenticatedUser}
            userRoleLabel={currentUser?.role?.replace('_', ' ')}
            dashboardHref={dashboardHref}
            onLogout={logout}
          />

          <main id="main-content">
            {/* ================================================================
                SECTION 1 · WEBGL HERO (FLOATS OVER OPEN 3D COACHING REGISTER)
               ================================================================ */}
            <section className="ascend-hero px-4 sm:px-6 pt-6 sm:pt-10 pb-8">
              <div className="mx-auto max-w-4xl text-center flex flex-col items-center">
                <p
                  data-reveal=""
                  style={{ '--rd': '30ms' } as CSSProperties}
                  className="inline-flex items-center gap-2 caption-4 text-[#5E454C] dark:text-rose-200/80 mb-2"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C] dark:bg-[#FDA4AF]" />
                  <span>Built for Indian tuition and coaching classes</span>
                </p>

                <HandwritingHeroTitle startNow={bootReady} />

                <p
                  data-reveal=""
                  style={{ '--rd': '140ms' } as CSSProperties}
                  className="mt-4 max-w-2xl text-base sm:text-lg font-medium leading-relaxed text-[#4B3239] dark:text-rose-100/85"
                >
                  Replace paper registers with one live digital book connecting{' '}
                  <strong className="font-semibold text-[#1B0D11] dark:text-white">tutors</strong>,{' '}
                  <strong className="font-semibold text-[#1B0D11] dark:text-white">parents</strong>, and{' '}
                  <strong className="font-semibold text-[#1B0D11] dark:text-white">students</strong> at zero fee cut.
                </p>

                <div
                  data-reveal=""
                  style={{ '--rd': '210ms' } as CSSProperties}
                  className="mt-6 flex flex-wrap items-center justify-center gap-3"
                >
                  <Magnet>
                    <ClickSpark sparkColor={['#BE123C', '#E11D48', '#FDA4AF']} sparkCount={10}>
                      <Link
                        href={isAuthenticatedUser ? dashboardHref : '/register'}
                        data-cursor="flame"
                        className="ruby-pill-cta text-sm sm:text-base font-semibold"
                      >
                        <span>
                          {isAuthenticatedUser ? 'Open My Dashboard' : 'Start Free Right Now'}
                        </span>
                        <span className="ruby-pill-cta__dot" aria-hidden="true">
                          <ArrowRight className="h-4 w-4" />
                        </span>
                      </Link>
                    </ClickSpark>
                  </Magnet>

                  <button
                    type="button"
                    data-cursor="cta"
                    onClick={() => scrollToSection('showcase')}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/20 bg-white/90 dark:bg-[#260912]/85 px-5 py-3 button-sm text-[#1B0D11] dark:text-rose-50 hover:bg-[#1B0D11] hover:text-white dark:hover:bg-[#E11D48] shadow-xs backdrop-blur-md active:scale-[0.96] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C]"
                  >
                    <LayoutDashboard className="h-4 w-4 text-[#BE123C] dark:text-rose-300" />
                    <span>Explore Live Portals</span>
                  </button>
                </div>

                <div
                  data-reveal=""
                  style={{ '--rd': '275ms' } as CSSProperties}
                  className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 caption-4 text-[#5E454C] dark:text-rose-200/75"
                >
                  <span className="caption-3 text-[#BE123C] dark:text-[#FDA4AF]">
                    Every stream supported
                  </span>
                  <span aria-hidden="true" className="text-rose-950/25 dark:text-rose-200/25">·</span>
                  <span>KG to 10th Std</span>
                  <span aria-hidden="true" className="text-rose-950/25 dark:text-rose-200/25">·</span>
                  <span>11th &amp; 12th Jr. College</span>
                  <span aria-hidden="true" className="text-rose-950/25 dark:text-rose-200/25">·</span>
                  <span>JEE / NEET / CET</span>
                  <span aria-hidden="true" className="text-rose-950/25 dark:text-rose-200/25">·</span>
                  <span>Degree &amp; Skill Batches</span>
                </div>
              </div>

              {/* Open floor for wide-open WebGL 3D Coaching Register Book */}
              <div className="min-h-[34vh] sm:min-h-[38vh]" aria-hidden="true" />
            </section>

            {/* ================================================================
                SECTION 2 · SIX PORTAL CAPABILITIES (TYPE SCALE + WAVE STAGGER)
               ================================================================ */}
            <section
              id="features"
              className="relative mx-auto max-w-6xl px-4 sm:px-6 py-20 sm:py-24 scroll-mt-16"
            >
              <div className="mx-auto max-w-2xl text-center">
                <h2
                  data-reveal=""
                  style={{ '--rd': '60ms' } as CSSProperties}
                  className="heading-2 text-[#1B0D11] dark:text-white"
                >
                  What tutors manage,{' '}
                  <span className="text-[#BE123C] dark:text-[#FDA4AF]">parents see,</span>{' '}
                  and students study
                </h2>
                <p
                  data-reveal=""
                  style={{ '--rd': '135ms' } as CSSProperties}
                  className="mt-4 text-base sm:text-lg font-medium leading-relaxed text-[#5E454C] dark:text-rose-100/80"
                >
                  Every role opens an isolated workspace matched strictly to its permissions, with zero leaked fee figures on student logins and clear parent reminders.
                </p>
              </div>

              <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {PORTAL_CAPABILITIES.map((card, idx) => {
                  const Icon = card.icon;
                  const isEmerald = card.tone === 'emerald';
                  const isAmber = card.tone === 'amber';
                  return (
                    <div
                      key={card.title}
                      data-reveal=""
                      style={{ '--rd': `${CAPABILITY_DELAYS[idx] ?? 0}ms` } as CSSProperties}
                      data-cursor="card"
                      className="group ruby-liquid-glass rounded-2xl p-6 flex flex-col justify-between gap-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-3 mb-5">
                          <span
                            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 ${
                              isEmerald
                                ? 'bg-emerald-500/10 border-emerald-500/20 text-[#059669] dark:text-emerald-300'
                                : isAmber
                                  ? 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300'
                                  : 'bg-[#BE123C]/10 border-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]'
                            }`}
                          >
                            <Icon className="h-5 w-5" />
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 caption-4 ${
                              isEmerald
                                ? 'text-[#059669] dark:text-emerald-300'
                                : isAmber
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-[#5E454C] dark:text-rose-200/80'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isEmerald ? 'bg-emerald-500' : isAmber ? 'bg-amber-500' : 'bg-[#BE123C] dark:bg-[#FDA4AF]'
                              }`}
                            />
                            {card.role}
                          </span>
                        </div>

                        <h3 className="heading-6 text-[#1B0D11] dark:text-white">
                          {card.title}
                        </h3>
                        <p className="mt-2.5 body-6 text-[#5E454C] dark:text-rose-100/75 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ================================================================
                SECTION 3 · SCROLL-LINKED WORD REVEAL TAGLINE
               ================================================================ */}
            <ScrollTaglineReveal />

            {/* ================================================================
                SECTION 4 · INTERACTIVE PORTAL SHOWCASE (SLIDING SPRING PILL + ROLL)
               ================================================================ */}
            <section
              id="showcase"
              className="relative mx-auto max-w-6xl px-4 sm:px-6 py-20 sm:py-24 scroll-mt-16"
            >
              <div className="grid gap-10 lg:grid-cols-12 items-center">
                <div className="lg:col-span-5 lg:order-2 space-y-5">
                  <div
                    data-reveal=""
                    className="inline-flex flex-wrap gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/20 bg-white/85 dark:bg-[#260912]/85 p-1 backdrop-blur-md"
                    role="tablist"
                    aria-label="Preview BatchFlow user portals"
                  >
                    {(
                      [
                        { key: 'tutor', label: 'Tutor Portal' },
                        { key: 'parent', label: 'Parent Portal' },
                        { key: 'student', label: 'Student Portal' },
                      ] as const
                    ).map((tab) => {
                      const active = activePortalTab === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          data-cursor="detent"
                          onClick={() => setActivePortalTab(tab.key)}
                          className={`relative rounded-lg px-3.5 py-2 caption-3 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C] ${
                            active
                              ? 'text-white'
                              : 'text-[#5E454C] dark:text-rose-200/75 hover:text-[#1B0D11] dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="showcase-portal-pill"
                              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                              className="absolute inset-0 rounded-lg bg-[#BE123C] shadow-xs"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={activePortalTab}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-4"
                    >
                      <h2 className="heading-3 text-[#1B0D11] dark:text-white">
                        {activeShowcase.heading}
                      </h2>

                      <p className="body-2 text-[#5E454C] dark:text-rose-100/80">
                        {activeShowcase.summary}
                      </p>

                      <ul className="space-y-2.5 body-5">
                        {activeShowcase.points.map((pt) => (
                          <li key={pt} className="flex items-start gap-2.5 text-[#3F101E] dark:text-rose-100/90">
                            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#059669]/12 text-[#059669] dark:text-emerald-300">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="pt-1 flex flex-wrap gap-3">
                        <Link
                          href={activeShowcase.primaryHref}
                          data-cursor="flame"
                          className="ruby-pill-cta button-sm"
                        >
                          <span>{activeShowcase.primaryLabel}</span>
                          <span className="ruby-pill-cta__dot" aria-hidden="true">
                            <ArrowRight className="h-4 w-4" />
                          </span>
                        </Link>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* Left Interactive Portal Preview Card */}
                <div
                  data-reveal=""
                  style={{ '--rd': '120ms' } as CSSProperties}
                  className="lg:col-span-7 lg:order-1"
                >
                  <div className="ruby-liquid-glass rounded-2xl p-6 space-y-5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="title-3 text-[#1B0D11] dark:text-white">
                          {activeShowcase.chartTitle}
                        </p>
                        <p className="caption-5 text-[#765F66] dark:text-rose-200/70">
                          {activePortalTab === 'tutor'
                            ? 'Tap students below to toggle presence and watch charts react live'
                            : activePortalTab === 'parent'
                              ? 'Live child sync through tutor issued credentials'
                              : 'Secured by Student ID and four digit PIN with fees masked'}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 caption-3 text-[#059669] dark:text-emerald-300 shrink-0">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                        {activeShowcase.chartBadge}
                      </span>
                    </div>

                    {/* 7-Bar Equalizer Visualization reacting dynamically */}
                    <div
                      key={`bars-${activePortalTab}`}
                      className="h-36 sm:h-40 rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-[#FAF5F5]/85 dark:bg-[#19050B]/85 px-4 pt-4 pb-3 flex items-end gap-2.5 sm:gap-3"
                    >
                      {dynamicBars.map((pct, i) => (
                        <div key={i} className="flex-1 h-full flex flex-col justify-end items-center gap-1.5">
                          <div
                            className="asc-dash-bar w-full rounded-t-md rounded-b-xs bg-gradient-to-t from-[#BE123C]/45 via-[#E11D48] to-[#FB7185] transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                            style={
                              {
                                height: `${pct}%`,
                                '--bd': `${i * 55}ms`,
                              } as CSSProperties
                            }
                          />
                        </div>
                      ))}
                    </div>

                    {activePortalTab === 'tutor' ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between caption-4">
                          <span className="caption-3 text-[#1B0D11] dark:text-rose-100">
                            Live Session Roll Call
                          </span>
                          <span className="tabular-nums caption-3 text-[#BE123C] dark:text-[#FDA4AF]">
                            <OdometerNumber value={presentCount} startOnView={false} />/{attendanceRows.length} Present (<OdometerNumber value={presentPercent} suffix="%" startOnView={false} />)
                          </span>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          {attendanceRows.map((row) => (
                            <button
                              key={row.id}
                              type="button"
                              onClick={() =>
                                setAttendanceRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, present: !r.present } : r
                                  )
                                )
                              }
                              className="flex items-center justify-between rounded-xl border border-rose-950/12 dark:border-rose-200/12 bg-white/85 dark:bg-[#260912]/85 px-3 py-2.5 text-left caption-4 hover:border-[#BE123C] active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C]"
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-100 dark:bg-rose-950 caption-3 text-[#BE123C] dark:text-rose-300">
                                  {row.initials}
                                </span>
                                <span className="truncate caption-3 text-[#1B0D11] dark:text-white">
                                  {row.name}
                                </span>
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 caption-3 shrink-0 transition-colors ${
                                  row.present
                                    ? 'text-[#059669] dark:text-emerald-300'
                                    : 'text-[#BE123C] dark:text-rose-300'
                                }`}
                              >
                                {row.present ? (
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                ) : (
                                  <Clock className="h-3.5 w-3.5" />
                                )}
                                {row.present ? 'Present' : 'Absent'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : activePortalTab === 'parent' ? (
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/85 dark:bg-[#260912]/85 p-3.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="body-4 text-[#1B0D11] dark:text-white">Sibling Switcher</span>
                            <span className="caption-3 font-mono-num text-[#059669] dark:text-emerald-300">
                              2 linked
                            </span>
                          </div>
                          <p className="caption-5 text-[#5E454C] dark:text-rose-200/75">
                            Ananya Sharma (10th) · Kabir Sharma (7th)
                          </p>
                        </div>
                        <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/85 dark:bg-[#260912]/85 p-3.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="body-4 text-[#1B0D11] dark:text-white">Report &amp; UPI PDF</span>
                            <span className="inline-flex items-center gap-1 caption-3 text-[#BE123C] dark:text-[#FDA4AF]">
                              <WhatsAppIcon className="h-3.5 w-3.5" /> Ready
                            </span>
                          </div>
                          <p className="caption-5 text-[#5E454C] dark:text-rose-200/75">
                            Multi month academic report and instant receipt
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/85 dark:bg-[#260912]/85 p-3.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 body-4 text-[#1B0D11] dark:text-white">
                              <Lock className="h-3.5 w-3.5 text-[#059669]" /> Fees Privacy Lock
                            </span>
                            <span className="caption-3 font-mono-num text-amber-700 dark:text-amber-300">
                              14d streak
                            </span>
                          </div>
                          <p className="caption-5 text-[#5E454C] dark:text-rose-200/75">
                            Homework upload and Notes Vault PDFs active
                          </p>
                        </div>
                        <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/85 dark:bg-[#260912]/85 p-3.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="body-4 text-[#1B0D11] dark:text-white">Reload Safe Quiz</span>
                            <span className="caption-3 font-mono-num text-[#BE123C] dark:text-rose-200">
                              18:20 left
                            </span>
                          </div>
                          <p className="caption-5 text-[#5E454C] dark:text-rose-200/75">
                            Progress resumes cleanly where left
                          </p>
                        </div>
                      </div>
                    )}

                    {/* GPU ScaleX Animated Metric Tracks */}
                    <div key={`tracks-${activePortalTab}`} className="space-y-2.5 pt-1">
                      {activeShowcase.rows.map((row, idx) => (
                        <div key={row.label} className="grid grid-cols-[150px_1fr_44px] items-center gap-3 caption-4">
                          <span className="truncate caption-4 text-[#5E454C] dark:text-rose-200/80">
                            {row.label}
                          </span>
                          <div className="h-2 rounded-full bg-rose-950/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className="asc-dash-fill h-full w-full rounded-full bg-gradient-to-r from-[#BE123C] to-[#FB7185]"
                              style={
                                {
                                  '--fw-scale': (row.pct / 100).toFixed(2),
                                  '--fd': `${120 + idx * 65}ms`,
                                } as CSSProperties
                              }
                            />
                          </div>
                          <span className="text-right tabular-nums caption-3 text-[#1B0D11] dark:text-white">
                            {row.pct}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* 4-Column Rolling Odometer Stats Grid */}
              <div className="mt-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[
                  { value: 0, prefix: '₹', suffix: '', decimals: 0, label: 'Commission cut on UPI fees' },
                  { value: 3, prefix: '', suffix: ' Portals', decimals: 0, label: 'Tutor, Parent & Student PIN views' },
                  { value: 94.8, prefix: '', suffix: '%', decimals: 1, label: 'Average class visibility rate' },
                  { value: 100, prefix: '', suffix: '%', decimals: 0, label: 'Tenant RLS data isolation' },
                ].map((stat, idx) => (
                  <div
                    key={stat.label}
                    data-reveal=""
                    style={{ '--rd': `${idx * 65}ms` } as CSSProperties}
                    className="ruby-liquid-glass rounded-2xl p-6 text-center transition-transform duration-300 hover:-translate-y-0.5"
                  >
                    <p className="heading-3 tabular-nums text-[#1B0D11] dark:text-white">
                      <OdometerNumber
                        value={stat.value}
                        decimals={stat.decimals}
                        prefix={stat.prefix}
                        suffix={stat.suffix}
                      />
                    </p>
                    <p className="mt-2 caption-2 text-[#5E454C] dark:text-rose-200/75">
                      {stat.label}
                    </p>
                  </div>
                ))}
              </div>

              {/* Aligned Three-Role Login & Registration Cards */}
              <div className="mt-14 grid gap-6 md:grid-cols-3">
                {[
                  {
                    role: 'Tutor / Coaching Owner',
                    tag: 'Full workspace control',
                    hrefSign: '/register',
                    labelSign: 'Tutor Sign Up',
                    hrefLog: '/login?portal=tutor',
                    labelLog: 'Tutor Login',
                    desc: 'Create batches, manage UPI and cash fees, schedule holidays, review homework, and issue parent and student logins.',
                    icon: UserCheck,
                  },
                  {
                    role: 'Parent / Guardian',
                    tag: 'Mobile + 6-digit PIN',
                    hrefSign: '/contact',
                    labelSign: 'Need Access?',
                    hrefLog: '/login?portal=parent',
                    labelLog: 'Parent Login',
                    desc: 'Track child attendance, view priority messages, check fee breakdowns, and download receipts and report cards.',
                    icon: Users,
                  },
                  {
                    role: 'Student Workspace',
                    tag: 'Student ID + 4-digit PIN',
                    hrefSign: '/student-login?tab=access',
                    labelSign: 'Get Access',
                    hrefLog: '/student-login',
                    labelLog: 'Student Login',
                    desc: 'Upload multi page homework, attempt timed exit quizzes, review PYQ notes, stars, and award certificates.',
                    icon: GraduationCap,
                  },
                ].map((portal, idx) => {
                  const Icon = portal.icon;
                  return (
                    <div
                      key={portal.role}
                      data-reveal=""
                      style={{ '--rd': `${idx * 75}ms` } as CSSProperties}
                      className="ruby-liquid-glass rounded-2xl p-6 flex flex-col justify-between gap-5 transition-transform duration-300 hover:-translate-y-1"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#BE123C]/10 dark:bg-rose-950 text-[#BE123C] dark:text-[#FDA4AF]">
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="caption-4 text-[#765F66] dark:text-rose-200/75">
                            {portal.tag}
                          </span>
                        </div>
                        <h3 className="heading-6 text-[#1B0D11] dark:text-white">
                          {portal.role}
                        </h3>
                        <p className="body-6 text-[#5E454C] dark:text-rose-200/75">
                          {portal.desc}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <Link
                          href={portal.hrefLog}
                          data-cursor="flame"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] px-3 py-2.5 caption-3 text-white active:scale-[0.96] transition-all"
                        >
                          <KeyRound className="h-3.5 w-3.5" /> {portal.labelLog}
                        </Link>
                        <Link
                          href={portal.hrefSign}
                          data-cursor="cta"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/85 dark:bg-[#19050B] px-3 py-2.5 caption-3 text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 dark:hover:bg-[#350D1A] active:scale-[0.96] transition-all"
                        >
                          <UserPlus className="h-3.5 w-3.5" /> {portal.labelSign}
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ================================================================
                SECTION 5 · PRICING STRIP (PIXELCARD WITH STRICT TYPE SCALE)
               ================================================================ */}
            <section
              id="pricing"
              className="relative mx-auto max-w-6xl px-4 sm:px-6 py-20 sm:py-24 scroll-mt-16"
            >
              <div className="asc-copy-halo mx-auto max-w-xl text-center space-y-2.5 mb-12">
                <h2
                  data-reveal=""
                  style={{ '--rd': '60ms' } as CSSProperties}
                  className="heading-3 text-[#1B0D11] dark:text-white"
                >
                  Choose a plan built for your batch size
                </h2>
              </div>

              <div className="grid gap-6 lg:grid-cols-3 items-stretch">
                {PRICING_PLANS.map((plan, idx) => (
                  <div
                    key={plan.name}
                    data-reveal=""
                    style={{ '--rd': `${idx * 75}ms` } as CSSProperties}
                    className="flex"
                  >
                    <PixelCard
                      variant={plan.highlight ? 'ruby' : 'pink'}
                      theme={plan.highlight ? 'dark' : theme === 'dark' ? 'dark' : 'light'}
                      colors={
                        plan.highlight
                          ? ['#FFF1F2', '#FDA4AF', '#FB7185', '#BE123C']
                          : theme === 'dark'
                            ? ['#FDA4AF', '#FB7185', '#BE123C']
                            : ['#BE123C', '#E11D48', '#FDA4AF']
                      }
                      glowColor={plan.highlight ? '#E11D48' : theme === 'dark' ? '#FB7185' : '#BE123C'}
                      gap={plan.highlight ? 5 : 6}
                      speed={plan.highlight ? 42 : 34}
                      pixelSize={plan.highlight ? 2.4 : 2.1}
                      origin="pointer"
                      trigger="hover"
                      intro
                      introDelay={idx * 100}
                      noFocus
                      radius={16}
                      className={`w-full h-full transition-transform duration-300 hover:-translate-y-1 ${
                        plan.highlight
                          ? '!bg-[#1E050D] text-[#FDF2F4] ring-1 ring-[#FB7185]/45'
                          : theme === 'dark'
                            ? '!bg-[#18050B]/95 text-white'
                            : '!bg-white/95 text-[#1B0D11]'
                      }`}
                    >
                      <div className="h-full p-6 sm:p-7 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="heading-5">{plan.name}</h3>
                            {plan.highlight && (
                              <span className="caption-3 text-[#FDA4AF]">
                                Recommended
                              </span>
                            )}
                          </div>
                          <p
                            className={`mt-2 caption-2 ${
                              plan.highlight ? 'text-rose-200/80' : 'text-[#5E454C] dark:text-rose-200/75'
                            }`}
                          >
                            {plan.desc}
                          </p>
                          <div className="mt-5 flex items-baseline gap-1">
                            <span className="heading-3 font-mono-num tabular-nums">
                              <OdometerNumber value={plan.priceValue} prefix="₹" />
                            </span>
                            <span
                              className={`body-5 ${
                                plan.highlight ? 'text-rose-200/75' : 'text-[#765F66] dark:text-rose-200/65'
                              }`}
                            >
                              {plan.period}
                            </span>
                          </div>
                          <ul
                            className={`mt-6 space-y-2.5 body-6 ${
                              plan.highlight ? 'text-rose-100' : 'text-[#4B3239] dark:text-rose-100/90'
                            }`}
                          >
                            {plan.features.map((f) => (
                              <li key={f} className="flex items-start gap-2">
                                <Check
                                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                                    plan.highlight ? 'text-[#34D399]' : 'text-[#059669]'
                                  }`}
                                />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <Link
                          href="/register"
                          data-cursor={plan.highlight ? 'flame' : 'cta'}
                          className={`mt-8 inline-flex items-center justify-center gap-1.5 rounded-xl px-5 py-3 button-sm active:scale-[0.96] transition-all ${
                            plan.highlight
                              ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white shadow-sm'
                              : 'border border-rose-950/15 dark:border-rose-200/20 bg-white/90 dark:bg-[#19050B] text-[#1B0D11] dark:text-white hover:bg-rose-50 dark:hover:bg-[#350D1A]'
                          }`}
                        >
                          <span>{plan.cta}</span>
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </PixelCard>
                  </div>
                ))}
              </div>
            </section>

            {/* ================================================================
                SECTION 6 · INTERACTIVE FAQ ACCORDION (MICRO-INTERACTIONS)
               ================================================================ */}
            <section
              id="faq"
              aria-label="Frequently asked coaching workflow questions"
              className="relative mx-auto max-w-4xl px-4 sm:px-6 pb-10"
            >
              <div className="asc-copy-halo mx-auto max-w-xl text-center space-y-2 mb-8">
                <h2 className="heading-4 text-[#1B0D11] dark:text-white">
                  Common questions from coaching institutes
                </h2>
              </div>

              <div className="space-y-3">
                {HOME_FAQS.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div
                      key={item.question}
                      data-reveal=""
                      style={{ '--rd': `${idx * 55}ms` } as CSSProperties}
                      className="rounded-2xl border border-rose-950/12 dark:border-rose-200/15 bg-white/90 dark:bg-[#19050B]/92 backdrop-blur-md overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx((prev) => (prev === idx ? -1 : idx))}
                        aria-expanded={isOpen}
                        className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-rose-50/40 dark:hover:bg-white/[0.03] active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#BE123C]"
                      >
                        <span className="title-3 font-semibold text-[#1B0D11] dark:text-white">
                          {item.question}
                        </span>
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-rose-950/12 dark:border-rose-200/15 text-[#BE123C] dark:text-[#FDA4AF] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isOpen ? 'rotate-45 bg-[#BE123C]/10' : 'rotate-0'
                          }`}
                          aria-hidden="true"
                        >
                          <Plus className="h-4 w-4" />
                        </span>
                      </button>

                      <div className="faq-accordion-panel" data-open={isOpen ? 'true' : 'false'}>
                        <div className="faq-accordion-inner">
                          <p className="px-6 pb-5 pt-0.5 body-6 text-[#4B3239] dark:text-rose-100/80 leading-relaxed">
                            {item.answer}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* ================================================================
                SECTION 7 · FINAL RE-OPENED 3D BOOK CTA & ARCHITECTURAL FOOTER
               ================================================================ */}
            <section id="cta" className="relative mx-auto max-w-6xl px-4 sm:px-6 pt-16 pb-10">
              <div className="ruby-liquid-glass ruby-liquid-glass--dark mx-auto max-w-3xl rounded-2xl px-6 py-10 sm:px-14 sm:py-14 text-center text-[#FDF2F4]">
                <h2
                  data-reveal=""
                  style={{ '--rd': '80ms' } as CSSProperties}
                  className="heading-2 text-[#FDF2F4]"
                >
                  Put every batch, fee &amp; portal on a{' '}
                  <span className="text-[#FDA4AF]">calmer track</span>
                </h2>
                <p
                  data-reveal=""
                  style={{ '--rd': '150ms' } as CSSProperties}
                  className="mt-4 body-2 text-rose-100/85 max-w-lg mx-auto"
                >
                  Launch in minutes with zero credit card and zero UPI commission. Built cleanly for tutors, parents, and students.
                </p>

                <div
                  data-reveal=""
                  style={{ '--rd': '220ms' } as CSSProperties}
                  className="mt-7 flex flex-wrap items-center justify-center gap-3"
                >
                  <Magnet>
                    <ClickSpark sparkColor={['#FFFFFF', '#FDA4AF', '#E11D48']} sparkCount={10}>
                      <Link
                        href={isAuthenticatedUser ? dashboardHref : '/register'}
                        data-cursor="flame"
                        className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 button-sm text-[#260912] shadow-md hover:bg-rose-50 active:scale-[0.96] transition-all"
                      >
                        <span>
                          {isAuthenticatedUser ? 'Open My Dashboard' : 'Start Free Right Now'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </ClickSpark>
                  </Magnet>
                  <Link
                    href="/contact"
                    data-cursor="cta"
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-200/25 bg-white/[0.08] px-6 py-3 button-sm text-white hover:bg-white/[0.16] active:scale-[0.96] transition-all"
                  >
                    <span>Talk to Support</span>
                  </Link>
                </div>
              </div>

              {/* Open-Air Visual Showcase Window so re-opened 3D Book gleams unobstructed above Footer */}
              <div className="min-h-[300px] sm:min-h-[350px]" aria-hidden="true" />

              <footer className="relative z-20 rounded-3xl border border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/95 dark:bg-[#0E0307]/95 backdrop-blur-xl p-6 sm:p-9 shadow-sm">
                <div className="flex flex-col md:flex-row items-start justify-between gap-8">
                  <div className="space-y-2.5 max-w-xs">
                    <ClassoraLogo size="sm" variant="ruby" subtitle="Tuition & Coaching OS" />
                    <p className="caption-5 text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
                      The calmer digital register connecting Indian tutors, parents, and students with isolated PostgreSQL row security.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-8 sm:gap-12 caption-4">
                    <div className="space-y-2">
                      <p className="caption-3 uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
                        Portals
                      </p>
                      <div className="flex flex-col gap-1.5 text-[#3F101E] dark:text-rose-100/85">
                        <Link href="/register" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Tutor Sign Up
                        </Link>
                        <Link href="/login?portal=parent" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Parent Portal Login
                        </Link>
                        <Link href="/student-login" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Student PIN Login
                        </Link>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="caption-3 uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
                        Platform
                      </p>
                      <div className="flex flex-col gap-1.5 text-[#3F101E] dark:text-rose-100/85">
                        <button
                          type="button"
                          onClick={() => scrollToSection('features')}
                          className="py-1.5 text-left hover:text-[#BE123C] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          Capabilities
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollToSection('showcase')}
                          className="py-1.5 text-left hover:text-[#BE123C] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          Live Portals
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollToSection('pricing')}
                          className="py-1.5 text-left hover:text-[#BE123C] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          Plans &amp; Fees
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="caption-3 uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
                        Support &amp; Legal
                      </p>
                      <div className="flex flex-col gap-1.5 text-[#3F101E] dark:text-rose-100/85">
                        <Link href="/login" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Account Login
                        </Link>
                        <Link href="/contact" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Contact Us
                        </Link>
                        <Link href="/privacy" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Privacy Policy
                        </Link>
                        <Link href="/terms" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Terms of Use
                        </Link>
                        <Link href="/refund-policy" className="py-1.5 hover:text-[#BE123C] dark:hover:text-white transition-colors">
                          Refund Policy
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-10 pt-6 border-t border-rose-950/10 dark:border-rose-200/10 flex flex-col sm:flex-row items-center justify-between gap-2 caption-5 text-[#765F66] dark:text-rose-200/60">
                  <span>© {currentYear} BatchFlow · Coaching Management OS · Row Level Security.</span>
                  <span className="inline-flex items-center gap-1 caption-4 text-amber-800 dark:text-amber-400">
                    <Star className="h-3.5 w-3.5 fill-current" /> Zero Gateway Commission
                  </span>
                </div>
              </footer>
            </section>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
