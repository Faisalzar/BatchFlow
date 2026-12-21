'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import Lenis from 'lenis';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck2,
  Check,
  FileText,
  GraduationCap,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Sparkles,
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
import { RubyMobileDrawer, type MobileNavEntry } from '@/components/home/RubyMobileDrawer';
import { BatchFlowBootSplash } from '@/components/ui/BatchFlowLoader';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { HOME_FAQS } from '@/lib/seo';

type PortalTab = 'tutor' | 'parent' | 'student';

const PORTAL_CAPABILITIES = [
  {
    role: 'Tutor Portal',
    title: '1-Tap Sessions & QR Check-In',
    desc: 'Mark Morning, Evening & custom batches with a 5-second Undo toast, holiday calendar auto-skip, and automatic end-of-day absent checks.',
    icon: CalendarCheck2,
    tone: 'ruby' as const,
  },
  {
    role: 'Tutor Portal',
    title: 'Zero-Cut UPI & Fee Ledger',
    desc: 'Accept direct UPI payments to your coaching QR at ₹0 fee cut. Track month-by-month pending dues and send 1-tap WhatsApp reminders.',
    icon: IndianRupee,
    tone: 'ruby' as const,
  },
  {
    role: 'Parent Portal',
    title: 'Live Attendance & Sibling View',
    desc: 'Parents join once with your Invite Code, switch across multiple linked children cleanly, check daily presence %, and see priority tutor notes.',
    icon: Users,
    tone: 'emerald' as const,
  },
  {
    role: 'Parent Portal',
    title: 'Fee Clarity & PDF Report Cards',
    desc: 'View exact month-wise pending dues, download branded PDF receipts immediately, and export custom date-range academic report cards.',
    icon: FileText,
    tone: 'emerald' as const,
  },
  {
    role: 'Student Portal',
    title: 'PIN Login, Homework & MCQ Quizzes',
    desc: 'Students sign in via ID + 4-digit PIN (with zero fee visibility), submit multi-page homework photos, and take reload-safe timed quizzes.',
    icon: BookOpen,
    tone: 'amber' as const,
  },
  {
    role: 'Student Portal',
    title: 'Stars, Streaks, Notes & Awards',
    desc: 'Earn stars and XP levels on tutor-approved work, browse certificates on the achievement shelf, and revise with PYQs from the Notes Vault.',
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
    heading: 'Run every batch, fee ledger, and review from one surface',
    summary:
      'Replace paper attendance books and manual payment chasing. Tutors mark presence in seconds, review multi-page homework photos, host timed quizzes, and delegate safely to co-teachers.',
    points: [
      'Morning & Evening attendance + EOD auto-absent safety check',
      'Month-wise fee ledger, installment plans & WhatsApp reminder queue',
      'Approve homework (+1★), grade tests, issue certificates & study notes',
    ],
    primaryHref: '/register',
    primaryLabel: 'Start Tutor Workspace',
    bars: [62, 88, 54, 95, 74, 84, 92],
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
    heading: 'See your child’s daily classes, marks, and clear fee receipts',
    summary:
      'Tutors create Parent Logins right inside enrollment — parents sign in with mobile number & 6-digit passcode to monitor attendance rates, priority announcements, approved work streaks, and downloadable PDFs.',
    points: [
      'Switch siblings under one parent mobile number cleanly',
      'Inspect exact pending months, direct UPI QR & instant PDF receipts',
      'Download custom multi-month PDF report cards & view award photos',
    ],
    primaryHref: '/login?portal=parent',
    primaryLabel: 'Parent Mobile Login',
    bars: [88, 92, 84, 96, 90, 95, 98],
    chartTitle: 'Ananya Sharma · Weekly Report',
    chartBadge: 'Parent View',
    rows: [
      { label: 'Monthly Presence', pct: 95 },
      { label: 'Homework On-Time', pct: 89 },
      { label: 'Unit Test Average', pct: 84 },
      { label: 'Fees Settled (UPI)', pct: 100 },
    ],
  },
  student: {
    eyebrow: 'Student Focus',
    heading: 'A clean, distraction-free study portal unlocked with ID & 4-digit PIN',
    summary:
      'Students stay focused strictly on learning — uploading multi-page homework notebooks, attempting timed quizzes safely across reloads, revising study vault PDFs, and collecting stars and certificates.',
    points: [
      'Strict zero fee visibility — only tutor-assigned study work shows',
      'Submit multiple homework photos + notes and resubmit if flagged',
      'Track stars, streak count, XP level, PYQ notes & certificate shelf',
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
    price: '₹0',
    period: '/ month',
    desc: 'For solo tutors & home classes moving off paper registers.',
    cta: 'Start Free',
    highlight: false,
    features: [
      'Up to 20 active students',
      'Morning, Evening & custom sessions',
      'Zero-fee UPI QR & Cash ledger',
      'Tutor-issued Parent Mobile + Student PIN portals',
      'Public class website & lead inquiry form',
    ],
  },
  {
    name: 'Pro',
    price: '₹399',
    period: '/ month',
    desc: 'Built for growing coaching classes & multi-batch academies.',
    cta: 'Start Pro',
    highlight: true,
    features: [
      'Up to 200 students across batches',
      'Branded PDF receipts & report cards',
      'Parent sibling switcher & real-time chat',
      'Timed MCQ exit quizzes & certificates',
      'Carry-forward arrears & expense book',
    ],
  },
  {
    name: 'Institute',
    price: '₹999',
    period: '/ month',
    desc: 'For larger institutes, Jr. Colleges & JEE / NEET test centers.',
    cta: 'Start Institute',
    highlight: false,
    features: [
      'Unlimited students & streams',
      'Multiple co-teacher permission roles',
      'QR door check-in & holiday calendar',
      'Strict multi-tenant Row-Level Security',
      'Priority onboarding & data assistance',
    ],
  },
];

export function HomeAscendClient() {
  const { theme } = useTheme();
  const { ready, currentUser, logout } = useClassora();
  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const [currentYear, setCurrentYear] = useState(2026);
  const [activeNavIndex, setActiveNavIndex] = useState(0);
  const [activePortalTab, setActivePortalTab] = useState<PortalTab>('tutor');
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

  // Lenis Smooth Scroll + Ascend Staggered IntersectionObserver Reveal + Clean History Scroll Spy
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

    // Scroll Spy with cached offsets (zero forced layout reads on scroll)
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
    const updateSpy = () => {
      spyRaf = 0;
      if (Date.now() < suppressSpyUntilRef.current) return;
      const y = window.scrollY;
      const atBottom = cachedWinHeight + y >= cachedDocHeight - 40;
      if (atBottom) {
        setActiveNavIndex((prev) => (prev === spyIds.length - 1 ? prev : spyIds.length - 1));
        return;
      }
      let matched = 0;
      for (let i = 1; i < sectionTops.length; i++) {
        if (sectionTops[i] - y <= 240) {
          matched = i;
        }
      }
      setActiveNavIndex((prev) => (prev === matched ? prev : matched));
    };

    const onScroll = () => {
      if (!spyRaf) spyRaf = window.requestAnimationFrame(updateSpy);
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

  useEffect(() => {
    setCurrentYear(new Date().getFullYear());
  }, []);

  const mobileNavEntries: MobileNavEntry[] = useMemo(
    () => [
      {
        id: 'top',
        label: 'Overview',
        caption: 'Open digital register & Hero highlights',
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
        caption: '₹0 Free tier, Pro & Coaching Institute plans',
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
    <div
      id="top"
      className="home-ascend relative min-h-screen overflow-x-clip bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4]"
    >
      <BatchFlowBootSplash onComplete={() => setBootReady(true)} />
      <StudioCursor isDark={theme === 'dark'} accent="ruby" />

      {/* Fixed Full-Viewport Real 3D Open-to-Closed-to-Open Coaching Register Book */}
      <AscendBookCanvas isDark={theme === 'dark'} />

      <div className="ascend-page">
        {/* ================================================================
            FIXED TOP RUBY NAVBAR WITH REACT BITS GOOEYNAV & THEME TOGGLE
           ================================================================ */}
        <header className="fixed top-0 left-0 right-0 z-50 border-b border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/95 dark:bg-[#0E0307]/95 backdrop-blur-xl shadow-xs">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-1.5 sm:gap-4 px-3 sm:px-6 py-2.5">
            <Link href="/" className="shrink-0 min-w-0" data-cursor="cta">
              <ClassoraLogo
                size="sm"
                variant="ruby"
                subtitle="Tuition & Coaching OS"
                hideSubtitleOnMobile
                className="origin-left scale-[0.86] sm:scale-100"
              />
            </Link>

            <div className="hidden lg:flex items-center justify-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/85 dark:bg-[#260912]/85 px-1.5 py-0.5 shadow-xs backdrop-blur-md">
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
                className="hidden lg:inline-flex items-center rounded-full px-3.5 py-2 text-xs font-semibold text-[#52343D] dark:text-rose-200/85 hover:text-[#BE123C] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Contact
              </Link>

              <ThemeToggle variant="ruby" className="origin-right scale-[0.88] sm:scale-100" />

              {isAuthenticatedUser ? (
                <>
                  <span className="hidden md:inline-flex items-center rounded-full border border-[#FBCFE8] dark:border-rose-800 bg-white/80 dark:bg-rose-950/60 px-3 py-1 text-[11px] font-semibold text-[#BE123C] dark:text-rose-300 capitalize">
                    {currentUser?.role?.replace('_', ' ')}
                  </span>
                  <Link
                    href={dashboardHref}
                    data-cursor="flame"
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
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
                    className="hidden sm:inline-flex items-center gap-1 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] px-3.5 py-2 text-xs font-semibold text-[#BE123C] dark:text-rose-300 hover:bg-white dark:hover:bg-rose-950/80 transition-colors cursor-pointer"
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
                    className="hidden sm:inline-flex items-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] px-4 py-2 text-xs sm:text-sm font-medium text-[#1B0D11] dark:text-rose-50 hover:bg-white dark:hover:bg-[#350D1A] transition-colors whitespace-nowrap"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/register"
                    data-cursor="flame"
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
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
                className="lg:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] text-[#1B0D11] dark:text-rose-50 transition-colors cursor-pointer"
              >
                {mobileMenuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
              </button>
            </div>
          </div>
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

        {/* ================================================================
            SECTION 1 · HERO (FLOATS OVER TOP HALF OF OPEN 3D BOOK)
           ================================================================ */}
        <main id="main-content">
        <section className="ascend-hero px-4 sm:px-6 pt-8 sm:pt-12 pb-8">
          <div className="mx-auto max-w-4xl text-center flex flex-col items-center">
            <div
              data-reveal=""
              style={{ '--rd': '40ms' } as CSSProperties}
              className="inline-flex items-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-1 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 shadow-xs backdrop-blur-md"
            >
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#BE123C] text-[10px] font-bold text-white">
                B
              </span>
              <span>Operating System for Indian Tuition &amp; Coaching Classes</span>
            </div>

            <HandwritingHeroTitle startNow={bootReady} />

            <p
              data-reveal=""
              style={{ '--rd': '180ms' } as CSSProperties}
              className="mt-4 max-w-2xl text-balance text-sm sm:text-lg text-[#4B3239] dark:text-rose-100/80 leading-relaxed"
            >
              Replace paper attendance with one live register connecting{' '}
              <strong className="font-semibold text-[#1B0D11] dark:text-white">tutors</strong>,{' '}
              <strong className="font-semibold text-[#1B0D11] dark:text-white">parents</strong>, and{' '}
              <strong className="font-semibold text-[#1B0D11] dark:text-white">students</strong> at ₹0 fee cut.
            </p>

            <div
              data-reveal=""
              style={{ '--rd': '260ms' } as CSSProperties}
              className="mt-6 flex flex-wrap items-center justify-center gap-3"
            >
              <Magnet>
                <ClickSpark sparkColor={['#BE123C', '#E11D48', '#FDA4AF']} sparkCount={10}>
                  <Link
                    href={isAuthenticatedUser ? dashboardHref : '/register'}
                    data-cursor="flame"
                    className="ruby-pill-cta text-xs sm:text-sm"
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
                className="inline-flex items-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white/90 dark:bg-[#260912]/85 px-5 py-3 text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-rose-50 hover:bg-[#1B0D11] hover:text-white dark:hover:bg-[#E11D48] shadow-xs backdrop-blur-md transition-all cursor-pointer"
              >
                <LayoutDashboard className="h-4 w-4 text-[#BE123C] dark:text-rose-300" />
                <span>Explore Live Portals</span>
              </button>
            </div>

            {/* Subtle stream labels preserving generous lower half for open 3D book */}
            <div
              data-reveal=""
              style={{ '--rd': '340ms' } as CSSProperties}
              className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-[#5E454C] dark:text-rose-200/70"
            >
              <span className="uppercase tracking-[0.16em] text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                Built for Every Stream
              </span>
              <span>KG – 10th Std</span>
              <span>11th – 12th Jr. College</span>
              <span>JEE / NEET / CET</span>
              <span>Degree &amp; Skill Batches</span>
            </div>
          </div>

          {/* Open breathing floor so the top half of the real wide-open 3D book dominates */}
          <div className="min-h-[34vh] sm:min-h-[38vh]" aria-hidden="true" />
        </section>

        {/* ================================================================
            SECTION 2 · SIX LIQUID-GLASS PORTAL CARDS (TUTOR · PARENT · STUDENT)
           ================================================================ */}
        <section
          id="features"
          className="relative mx-auto max-w-6xl px-4 sm:px-6 py-20 sm:py-28 scroll-mt-16"
        >
          <div className="asc-copy-halo mx-auto max-w-2xl text-center">
            <span
              data-reveal=""
              className="inline-block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#BE123C] dark:text-[#FDA4AF] mb-3"
            >
              Three Dedicated Portals in Sync
            </span>
            <h2
              data-reveal=""
              style={{ '--rd': '80ms' } as CSSProperties}
              className="text-3xl sm:text-5xl font-bold tracking-[-0.025em] leading-[1.06]"
            >
              What tutors manage,{' '}
              <span className="font-asc-italic font-normal text-[#BE123C] dark:text-[#FDA4AF]">
                parents see,
              </span>{' '}
              and students study
            </h2>
            <p
              data-reveal=""
              style={{ '--rd': '150ms' } as CSSProperties}
              className="mt-4 text-sm sm:text-lg text-[#5E454C] dark:text-rose-100/75 leading-relaxed"
            >
              Every role opens an isolated workspace tailored strictly to their permissions — no leaked fee figures on student logins, and zero missed parent reminders.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PORTAL_CAPABILITIES.map((card, idx) => {
              const Icon = card.icon;
              const isEmerald = card.tone === 'emerald';
              const isAmber = card.tone === 'amber';
              return (
                <div
                  key={card.title}
                  data-reveal=""
                  style={{ '--rd': `${(idx % 3) * 90}ms` } as CSSProperties}
                  data-cursor="card"
                  className="ruby-liquid-glass rounded-2xl p-6 sm:p-7 flex flex-col justify-between gap-4 transition-transform duration-300 hover:-translate-y-1"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <span
                        className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border ${
                          isEmerald
                            ? 'bg-emerald-500/12 border-emerald-500/25 text-[#059669] dark:text-emerald-300'
                            : isAmber
                              ? 'bg-amber-500/12 border-amber-500/25 text-amber-700 dark:text-amber-300'
                              : 'bg-[#BE123C]/10 border-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider border ${
                          isEmerald
                            ? 'border-emerald-500/25 bg-emerald-500/10 text-[#059669] dark:text-emerald-300'
                            : isAmber
                              ? 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : 'border-[#BE123C]/20 bg-[#BE123C]/10 text-[#BE123C] dark:text-rose-200'
                        }`}
                      >
                        {card.role}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold tracking-tight text-[#1B0D11] dark:text-white">
                      {card.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#5E454C] dark:text-rose-100/75">
                      {card.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ================================================================
            SECTION 3 · INTERACTIVE PORTAL SHOWCASE + 4 STATS + PRICING
           ================================================================ */}
        <section
          id="showcase"
          className="relative mx-auto max-w-6xl px-4 sm:px-6 py-20 sm:py-28 scroll-mt-16"
        >
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            {/* Right Copy + Portal Role Switcher (leaves right orbit room cleanly below copy for turning 3D closed book) */}
            <div className="asc-copy-halo lg:col-span-5 lg:order-2 space-y-5">
              <div
                data-reveal=""
                className="inline-flex flex-wrap gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white/80 dark:bg-[#260912]/80 p-1 backdrop-blur-md"
              >
                {(
                  [
                    { key: 'tutor', label: 'Tutor Portal' },
                    { key: 'parent', label: 'Parent Portal' },
                    { key: 'student', label: 'Student Portal' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    data-cursor="detent"
                    onClick={() => setActivePortalTab(tab.key)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                      activePortalTab === tab.key
                        ? 'bg-[#BE123C] text-white shadow-xs'
                        : 'text-[#5E454C] dark:text-rose-200/75 hover:text-[#1B0D11] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div data-reveal="" style={{ '--rd': '80ms' } as CSSProperties}>
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#BE123C] dark:text-[#FDA4AF] mb-2">
                  {activeShowcase.eyebrow}
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.025em] leading-[1.08]">
                  {activeShowcase.heading}
                </h2>
              </div>

              <p
                data-reveal=""
                style={{ '--rd': '150ms' } as CSSProperties}
                className="text-sm sm:text-base text-[#5E454C] dark:text-rose-100/75 leading-relaxed"
              >
                {activeShowcase.summary}
              </p>

              <ul
                data-reveal=""
                style={{ '--rd': '210ms' } as CSSProperties}
                className="space-y-2.5 text-xs sm:text-sm"
              >
                {activeShowcase.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5 text-[#3F101E] dark:text-rose-100/90">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#059669]/15 text-[#059669] dark:text-emerald-300">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>

              <div data-reveal="" style={{ '--rd': '260ms' } as CSSProperties} className="pt-1 flex flex-wrap gap-3">
                <Link
                  href={activeShowcase.primaryHref}
                  data-cursor="flame"
                  className="ruby-pill-cta text-xs sm:text-sm"
                >
                  <span>{activeShowcase.primaryLabel}</span>
                  <span className="ruby-pill-cta__dot" aria-hidden="true">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </Link>
              </div>
            </div>

            {/* Left Liquid-Glass Interactive Portal Preview Card */}
            <div
              data-reveal=""
              style={{ '--rd': '140ms' } as CSSProperties}
              className="lg:col-span-7 lg:order-1"
            >
              <div className="ruby-liquid-glass rounded-3xl p-5 sm:p-7 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm sm:text-base font-bold text-[#1B0D11] dark:text-white">
                      {activeShowcase.chartTitle}
                    </p>
                    <p className="text-xs text-[#765F66] dark:text-rose-200/70">
                      {activePortalTab === 'tutor'
                        ? 'Click rows below to toggle attendance & watch live rate adjust'
                        : activePortalTab === 'parent'
                          ? 'Real-time child sync via Tutor Invite Code'
                          : 'Secured by Student ID & 4-Digit PIN (fees masked)'}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-[#059669] dark:text-emerald-300 shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
                    {activeShowcase.chartBadge}
                  </span>
                </div>

                {/* Ascend 7-Bar Equalizer Visualization */}
                <div
                  key={`bars-${activePortalTab}`}
                  className="h-36 sm:h-40 rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-[#FAF5F5]/85 dark:bg-[#19050B]/85 px-4 pt-4 pb-3 flex items-end gap-2.5 sm:gap-3"
                >
                  {activeShowcase.bars.map((pct, i) => (
                    <div key={i} className="flex-1 h-full flex flex-col justify-end items-center gap-1.5">
                      <div
                        className="asc-dash-bar w-full rounded-t-lg rounded-b-sm bg-gradient-to-t from-[#BE123C]/35 via-[#E11D48] to-[#FDA4AF]"
                        style={
                          {
                            height: `${pct}%`,
                            '--bd': `${i * 75}ms`,
                          } as CSSProperties
                        }
                      />
                    </div>
                  ))}
                </div>

                {/* Interactive Sub-Panel: Tutor Toggle Rows OR Progress Bars */}
                {activePortalTab === 'tutor' ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#1B0D11] dark:text-rose-100">
                        Live Session Roll Call (Interactive)
                      </span>
                      <span className="tabular-nums font-bold text-[#BE123C] dark:text-[#FDA4AF]">
                        {presentCount}/{attendanceRows.length} Present ({presentPercent}%)
                      </span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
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
                          className="flex items-center justify-between rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/80 dark:bg-[#260912]/80 px-3 py-2 text-left text-xs hover:border-[#BE123C] transition cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-950 text-[10px] font-bold text-[#BE123C] dark:text-rose-300">
                              {row.initials}
                            </span>
                            <span className="truncate font-semibold text-[#1B0D11] dark:text-white">
                              {row.name}
                            </span>
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                              row.present
                                ? 'bg-emerald-500/15 text-[#059669] dark:text-emerald-300'
                                : 'bg-rose-500/15 text-[#BE123C] dark:text-rose-300'
                            }`}
                          >
                            {row.present ? 'Present' : 'Absent'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : activePortalTab === 'parent' ? (
                  <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/80 dark:bg-[#260912]/80 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#1B0D11] dark:text-white">Sibling Switcher</span>
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-[#059669] dark:text-emerald-300">
                          2 Linked
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                        Ananya Sharma (10th) · Kabir Sharma (7th)
                      </p>
                    </div>
                    <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/80 dark:bg-[#260912]/80 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#1B0D11] dark:text-white">Report &amp; UPI PDF</span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                          <WhatsAppIcon className="h-3 w-3" /> Ready
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                        Multi-month academic report + zero-fee receipt
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/80 dark:bg-[#260912]/80 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#1B0D11] dark:text-white">
                          <Lock className="h-3.5 w-3.5 text-[#059669]" /> Fees Privacy Lock
                        </span>
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          14 ★ Streak
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                        Multi-page homework + Notes Vault PDFs active
                      </p>
                    </div>
                    <div className="rounded-xl border border-rose-950/10 dark:border-rose-200/10 bg-white/80 dark:bg-[#260912]/80 p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#1B0D11] dark:text-white">Reload-Safe Quiz</span>
                        <span className="rounded-full bg-[#BE123C]/15 px-2 py-0.5 text-[10px] font-semibold text-[#BE123C] dark:text-rose-200">
                          18:20 Left
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                        Progress resumes exactly where left + Certificates tab
                      </p>
                    </div>
                  </div>
                )}

                {/* Ascend Animated Horizontal Metric Tracks */}
                <div key={`tracks-${activePortalTab}`} className="space-y-2.5 pt-1">
                  {activeShowcase.rows.map((row, idx) => (
                    <div key={row.label} className="grid grid-cols-[150px_1fr_40px] items-center gap-3 text-xs">
                      <span className="truncate font-medium text-[#5E454C] dark:text-rose-200/80">
                        {row.label}
                      </span>
                      <div className="h-2 rounded-full bg-rose-950/10 dark:bg-white/10 overflow-hidden">
                        <div
                          className="asc-dash-fill h-full rounded-full bg-gradient-to-r from-[#BE123C] to-[#FB7185]"
                          style={
                            {
                              '--fw': `${row.pct}%`,
                              '--fd': `${140 + idx * 80}ms`,
                            } as CSSProperties
                          }
                        />
                      </div>
                      <span className="text-right tabular-nums font-semibold text-[#1B0D11] dark:text-white">
                        {row.pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Ascend Stats Grid */}
          <div className="mt-14 sm:mt-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {[
              { value: '₹0', label: 'Commission cut on UPI fees' },
              { value: '3 Portals', label: 'Tutor, Parent & Student PIN views' },
              { value: '94.8%', label: 'Average class visibility rate' },
              { value: '100%', label: 'Tenant RLS data isolation' },
            ].map((stat, idx) => (
              <div
                key={stat.value}
                data-reveal=""
                style={{ '--rd': `${idx * 80}ms` } as CSSProperties}
                className="ruby-liquid-glass rounded-2xl p-6 text-center"
              >
                <p className="text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight bg-gradient-to-b from-[#1B0D11] to-[#BE123C] dark:from-white dark:to-[#FDA4AF] bg-clip-text text-transparent">
                  {stat.value}
                </p>
                <p className="mt-2 text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>

          {/* Direct Sign Up / Login Cards for All Three Roles */}
          <div className="mt-14 grid gap-5 md:grid-cols-3">
            {[
              {
                role: 'Tutor / Coaching Owner',
                tag: 'Full Admin',
                hrefSign: '/register',
                labelSign: 'Tutor Sign Up',
                hrefLog: '/login?portal=tutor',
                labelLog: 'Tutor Login',
                desc: 'Create batches, manage UPI & cash fees, schedule holidays, review homework, and issue parent & student logins.',
                icon: UserCheck,
              },
              {
                role: 'Parent / Guardian',
                tag: 'Mobile + Passcode',
                hrefSign: '/login?portal=parent',
                labelSign: 'Parent Login',
                hrefLog: '/contact',
                labelLog: 'Need Access?',
                desc: 'Track child attendance, view priority messages, check fee breakdowns, download receipts & report cards.',
                icon: Users,
              },
              {
                role: 'Student Workspace',
                tag: 'ID + 4-Digit PIN',
                hrefSign: '/student-login',
                labelSign: 'Student Login',
                hrefLog: '/student-login?tab=access',
                labelLog: 'Get Access',
                desc: 'Upload multi-page homework, attempt timed exit quizzes, view PYQ notes, stars & certificates.',
                icon: GraduationCap,
              },
            ].map((portal, idx) => {
              const Icon = portal.icon;
              return (
                <div
                  key={portal.role}
                  data-reveal=""
                  style={{ '--rd': `${idx * 90}ms` } as CSSProperties}
                  className="ruby-liquid-glass rounded-3xl p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#BE123C]/10 dark:bg-rose-950 text-[#BE123C] dark:text-[#FDA4AF]">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="rounded-full border border-rose-950/15 dark:border-rose-200/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#BE123C] dark:text-rose-200">
                        {portal.tag}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#1B0D11] dark:text-white">
                      {portal.role}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#5E454C] dark:text-rose-200/75">
                      {portal.desc}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href={portal.hrefSign}
                      data-cursor="flame"
                      className="inline-flex items-center justify-center gap-1 rounded-full bg-[#BE123C] hover:bg-[#9F1239] px-3 py-2.5 text-xs font-semibold text-white transition-colors"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> {portal.labelSign}
                    </Link>
                    <Link
                      href={portal.hrefLog}
                      data-cursor="cta"
                      className="inline-flex items-center justify-center gap-1 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/85 dark:bg-[#19050B] px-3 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 dark:hover:bg-[#350D1A] transition-colors"
                    >
                      <KeyRound className="h-3.5 w-3.5" /> {portal.labelLog}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ================================================================
            PRICING STRIP (RUBY LIQUID-GLASS CARDS)
           ================================================================ */}
        <section
          id="pricing"
          className="relative mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-24 scroll-mt-16"
        >
          <div className="asc-copy-halo mx-auto max-w-xl text-center space-y-2.5 mb-10">
            <span
              data-reveal=""
              className="inline-block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#BE123C] dark:text-[#FDA4AF]"
            >
              Transparent Pricing
            </span>
            <h2
              data-reveal=""
              style={{ '--rd': '80ms' } as CSSProperties}
              className="text-3xl sm:text-4xl font-bold tracking-tight"
            >
              Choose a plan built for your batch size
            </h2>
          </div>

          <div className="grid gap-6 lg:grid-cols-3 items-stretch">
            {PRICING_PLANS.map((plan, idx) => (
              <div
                key={plan.name}
                data-reveal=""
                style={{ '--rd': `${idx * 90}ms` } as CSSProperties}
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
                  introDelay={idx * 120}
                  noFocus
                  radius={24}
                  className={`w-full h-full transition-transform duration-300 hover:-translate-y-1 ${
                    plan.highlight
                      ? '!bg-[linear-gradient(165deg,#300715_0%,#19040B_58%,#0E0206_100%)] text-[#FDF2F4] ring-1 ring-[#FB7185]/45'
                      : theme === 'dark'
                        ? '!bg-[linear-gradient(180deg,rgba(35,8,17,0.92)_0%,rgba(16,4,9,0.96)_100%)] text-white'
                        : '!bg-[linear-gradient(180deg,rgba(255,255,255,0.95)_0%,rgba(250,242,243,0.92)_100%)] text-[#1B0D11]'
                  }`}
                >
                  <div className="h-full p-6 sm:p-7 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-bold">{plan.name}</h3>
                        {plan.highlight && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E11D48] px-3 py-1 text-[11px] font-semibold text-white">
                            <Sparkles className="h-3 w-3" /> Popular
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-1.5 text-xs ${
                          plan.highlight ? 'text-rose-200/80' : 'text-[#5E454C] dark:text-rose-200/75'
                        }`}
                      >
                        {plan.desc}
                      </p>
                      <div className="mt-5 flex items-baseline gap-1">
                        <span className="text-4xl font-extrabold tabular-nums">{plan.price}</span>
                        <span
                          className={`text-sm ${
                            plan.highlight ? 'text-rose-200/75' : 'text-[#765F66] dark:text-rose-200/65'
                          }`}
                        >
                          {plan.period}
                        </span>
                      </div>
                      <ul
                        className={`mt-6 space-y-2.5 text-xs sm:text-sm ${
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
                      className={`mt-8 inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-3 text-sm font-semibold transition-all ${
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
            AEO ANSWERS · FREQUENT COACHING QUESTIONS
           ================================================================ */}
        <section
          id="faq"
          aria-label="Frequently asked coaching workflow questions"
          className="relative mx-auto max-w-4xl px-4 sm:px-6 pb-8"
        >
          <div className="asc-copy-halo mx-auto max-w-xl text-center space-y-2 mb-8">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#BE123C] dark:text-[#FDA4AF]">
              Key Answers
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Common questions from coaching institutes
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {HOME_FAQS.map((item) => (
              <div
                key={item.question}
                className="rounded-2xl border border-rose-950/12 dark:border-rose-200/14 bg-white/85 dark:bg-[#19050B]/88 p-5 space-y-2"
              >
                <h3 className="text-sm sm:text-base font-bold leading-snug text-[#1B0D11] dark:text-white">
                  {item.question}
                </h3>
                <p className="text-xs sm:text-sm text-[#4B3239] dark:text-rose-100/80 leading-relaxed">
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================
            SECTION 4 · FINAL RE-OPENED 3D BOOK CTA & ARCHITECTURAL FOOTER
           ================================================================ */}
        <section id="cta" className="relative mx-auto max-w-6xl px-4 sm:px-6 pt-16 pb-10">
          <div className="ruby-liquid-glass ruby-liquid-glass--dark mx-auto max-w-3xl rounded-[28px] px-6 py-10 sm:px-14 sm:py-14 text-center text-[#FDF2F4]">
            <span
              data-reveal=""
              style={{ '--rd': '50ms' } as CSSProperties}
              className="inline-block text-[11px] font-semibold uppercase tracking-[0.18em] text-[#FDA4AF] mb-3"
            >
              Open Your Digital Register
            </span>
            <h2
              data-reveal=""
              style={{ '--rd': '120ms' } as CSSProperties}
              className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.06]"
            >
              Put every batch, fee &amp; portal on a{' '}
              <span className="font-asc-italic font-normal text-[#FDA4AF]">calmer track</span>
            </h2>
            <p
              data-reveal=""
              style={{ '--rd': '190ms' } as CSSProperties}
              className="mt-4 text-sm sm:text-base text-rose-100/85 max-w-lg mx-auto leading-relaxed"
            >
              Launch in minutes with zero credit card and ₹0 UPI commission. Built cleanly for tutors, parents, and students.
            </p>

            <div
              data-reveal=""
              style={{ '--rd': '260ms' } as CSSProperties}
              className="mt-7 flex flex-wrap items-center justify-center gap-3"
            >
              <Magnet>
                <ClickSpark sparkColor={['#FFFFFF', '#FDA4AF', '#E11D48']} sparkCount={10}>
                  <Link
                    href={isAuthenticatedUser ? dashboardHref : '/register'}
                    data-cursor="flame"
                    className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#260912] shadow-md hover:bg-rose-50 transition-colors"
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
                className="inline-flex items-center gap-2 rounded-full border border-rose-200/25 bg-white/[0.08] px-6 py-3 text-sm font-semibold text-white hover:bg-white/[0.16] transition-colors"
              >
                <span>Talk to Support</span>
              </Link>
            </div>
          </div>

          {/* Open-Air Visual Showcase Window so re-opened 3D Book gleams unobstructed above Footer */}
          <div className="min-h-[220px] sm:min-h-[290px]" aria-hidden="true" />

          <footer className="relative z-20 rounded-3xl border border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/95 dark:bg-[#0E0307]/95 backdrop-blur-xl p-6 sm:p-9 shadow-sm">
            <div className="flex flex-col md:flex-row items-start justify-between gap-8">
              <div className="space-y-2.5 max-w-xs">
                <ClassoraLogo size="sm" variant="ruby" subtitle="Tuition & Coaching OS" />
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
                  The calmer digital register connecting Indian tutors, parents, and students with strict RLS data isolation.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-8 sm:gap-12 text-xs">
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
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
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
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
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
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

            <div className="mt-10 pt-6 border-t border-rose-950/10 dark:border-rose-200/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#765F66] dark:text-rose-200/60">
              <span>© {currentYear} BatchFlow · Coaching Management OS · Multi-Tenant RLS.</span>
              <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-400 font-medium">
                <Star className="h-3.5 w-3.5 fill-current" /> Zero Gateway Commission
              </span>
            </div>
          </footer>
        </section>
        </main>
      </div>
    </div>
  );
}
