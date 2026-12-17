'use client';

import React, { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  Check,
  FileText,
  GraduationCap,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { AnimatedContent, ClickSpark, GooeyNav, Magnet } from '@/components/reactbits';
import { ChromaHandPen } from '@/components/home/ChromaHandPen';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';

const MANIFESTO_WORDS =
  'helps coaching owners eliminate paper registers, gain real-time visibility into student fees, attendance, and parent progress with zero-commission automation.'.split(
    ' '
  );

function AsteriskGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="currentColor" className={className} aria-hidden="true">
      <g transform="translate(18,18)">
        {[0, 72, 144, 216, 288].map((deg) => (
          <path
            key={deg}
            d="M0,-14 C2.8,-9.5 3.2,-4.5 0,-1.5 C-3.2,-4.5 -2.8,-9.5 0,-14 Z"
            transform={`rotate(${deg})`}
          />
        ))}
      </g>
    </svg>
  );
}

export function HomeOstrelClient() {
  const { theme } = useTheme();
  const { ready, currentUser, activeTuition, logout } = useClassora();
  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeNavIndex, setActiveNavIndex] = useState<number>(0);
  const suppressSpyUntilRef = useRef<number>(0);

  // Interactive Live Workflow Sandbox State (preserved from previous BatchFlow homepage)
  const [previewTab, setPreviewTab] = useState<'attendance' | 'fees' | 'updates' | 'reports'>(
    'attendance'
  );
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

  // Parallax & Scroll Animation DOM Refs
  const wireRef = useRef<SVGSVGElement | null>(null);
  const chipRef = useRef<HTMLDivElement | null>(null);
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const headlineRef = useRef<HTMLDivElement | null>(null);
  const infoRef = useRef<HTMLDivElement | null>(null);
  const handWrapRef = useRef<HTMLDivElement | null>(null);
  const handTiltRef = useRef<HTMLDivElement | null>(null);
  const card1Ref = useRef<HTMLDivElement | null>(null);
  const card2Ref = useRef<HTMLDivElement | null>(null);
  const statementRef = useRef<HTMLParagraphElement | null>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const statsRowRef = useRef<HTMLDivElement | null>(null);
  const statRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const navItems = useMemo(
    () => [
      { label: 'Dashboard', targetId: 'dashboard-showcase' },
      { label: 'Portals', targetId: 'portals' },
      { label: 'Workflows', targetId: 'features' },
      { label: 'Pricing', targetId: 'pricing' },
    ],
    []
  );

  const scrollToSection = (sectionId: string) => {
    const cleanId = sectionId.replace(/^#/, '');
    const idx = navItems.findIndex((i) => i.targetId === cleanId);
    if (idx >= 0) setActiveNavIndex(idx);
    const el = document.getElementById(cleanId);
    if (el) {
      suppressSpyUntilRef.current = Date.now() + 700;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Scroll-Spy + Clean URL History Handling
  useEffect(() => {
    const sectionIds = ['dashboard-showcase', 'portals', 'features', 'pricing'];
    const baseState = window.history.state;

    const handleHashIfPresent = () => {
      const rawHash = window.location.hash.replace(/^#/, '');
      if (rawHash && sectionIds.includes(rawHash)) {
        const idx = sectionIds.indexOf(rawHash);
        if (idx >= 0) setActiveNavIndex(idx);
        suppressSpyUntilRef.current = Date.now() + 700;
        window.setTimeout(() => {
          document.getElementById(rawHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
        window.history.replaceState(
          window.history.state ?? baseState,
          '',
          window.location.pathname + window.location.search
        );
      }
    };

    handleHashIfPresent();
    window.addEventListener('hashchange', handleHashIfPresent);

    let rafSpy = 0;
    const updateSpy = () => {
      rafSpy = 0;
      if (Date.now() < suppressSpyUntilRef.current) return;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
      if (atBottom) {
        setActiveNavIndex(sectionIds.length - 1);
        return;
      }
      let matched = 0;
      for (let i = 0; i < sectionIds.length; i++) {
        const el = document.getElementById(sectionIds[i]);
        if (el && el.getBoundingClientRect().top <= 200) {
          matched = i;
        }
      }
      setActiveNavIndex(matched);
    };

    const onSpyScroll = () => {
      if (!rafSpy) rafSpy = window.requestAnimationFrame(updateSpy);
    };

    window.addEventListener('scroll', onSpyScroll, { passive: true });
    return () => {
      if (rafSpy) window.cancelAnimationFrame(rafSpy);
      window.removeEventListener('hashchange', handleHashIfPresent);
      window.removeEventListener('scroll', onSpyScroll);
    };
  }, []);

  // Ostrel Parallax + Hand-Pen Turn + 3D Cards + Scroll Manifesto + Count-Up Loop
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      wordRefs.current.forEach((span) => span?.classList.add('is-lit'));
      statRefs.current.forEach((el) => {
        if (!el) return;
        const t = el.dataset.target || '0';
        const s = el.dataset.suffix || '';
        el.textContent = `${t}${s}`;
      });
      return undefined;
    }

    let mouseNX = 0.5;
    let mouseNY = 0.5;
    let curNX = 0.5;
    let curNY = 0.5;
    let lastMove = 0;
    let prevTime = performance.now();
    let rafId = 0;

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      mouseNX = Math.min(1, Math.max(0, e.clientX / (window.innerWidth || 1440)));
      mouseNY = Math.min(1, Math.max(0, e.clientY / (window.innerHeight || 900)));
      lastMove = performance.now();
    };

    const handleLeave = () => {
      lastMove = 0;
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      const isDesktop = (window.innerWidth || 0) >= 1024;
      if (isDesktop) {
        const isIdle = !lastMove || now - lastMove > 4000;
        const targetX = isIdle ? 0.5 + 0.3 * Math.sin(now * 0.0007) : mouseNX;
        const targetY = isIdle ? 0.5 + 0.18 * Math.sin(now * 0.00045) : mouseNY;
        const rate = isIdle ? 2.2 : 7;
        const k = 1 - Math.exp(-rate * dt);
        curNX += (targetX - curNX) * k;
        curNY += (targetY - curNY) * k;

        const ox = curNX - 0.5;
        const oy = curNY - 0.5;

        if (wireRef.current) {
          wireRef.current.style.transform = `translate3d(calc(${(-ox * -0.35 * 1.6).toFixed(2)} * var(--u)), calc(${(-oy * -0.35 * 1.2).toFixed(2)} * var(--u)), 0)`;
        }
        if (headlineRef.current) {
          headlineRef.current.style.transform = `translate3d(calc(${(-ox * 0.25 * 1.6).toFixed(2)} * var(--u)), calc(${(-oy * 0.25 * 1.2).toFixed(2)} * var(--u)), 0)`;
        }
        if (infoRef.current) {
          infoRef.current.style.transform = `translate3d(calc(${(-ox * 0.45 * 1.6).toFixed(2)} * var(--u)), calc(${(-oy * 0.45 * 1.2).toFixed(2)} * var(--u)), 0)`;
        }
        if (chipRef.current) {
          chipRef.current.style.transform = `translate3d(calc(${(-ox * 0.7 * 1.6).toFixed(2)} * var(--u)), calc(${(-oy * 0.7 * 1.2).toFixed(2)} * var(--u)), 0)`;
        }
        if (nodeRef.current) {
          nodeRef.current.style.transform = `translate3d(calc(${(-ox * 1.9 * 1.6).toFixed(2)} * var(--u)), calc(${(-oy * 1.9 * 1.2).toFixed(2)} * var(--u)), calc(2 * var(--u))) rotateY(${(ox * 34).toFixed(1)}deg) rotateX(${(-oy * 30).toFixed(1)}deg)`;
        }
        if (handWrapRef.current) {
          handWrapRef.current.style.transform = `translate3d(calc(${(ox * 1.8).toFixed(2)} * var(--u)), calc(${(oy * 0.9).toFixed(2)} * var(--u)), 0)`;
        }
        if (handTiltRef.current) {
          handTiltRef.current.style.transform = `rotateY(${(ox * 24).toFixed(2)}deg) rotateX(${(-oy * 10).toFixed(2)}deg) rotateZ(${(ox * 2.5).toFixed(2)}deg)`;
        }

        const vw = window.innerWidth || 1440;
        const vh = window.innerHeight || 900;
        [card1Ref.current, card2Ref.current].forEach((c) => {
          if (!c) return;
          const r = c.getBoundingClientRect();
          const cx = (r.left + r.width / 2) / vw;
          const cy = (r.top + r.height / 2) / vh;
          const dx = Math.max(-0.5, Math.min(0.5, mouseNX - cx));
          const dy = Math.max(-0.5, Math.min(0.5, mouseNY - cy));
          const rotY = lastMove ? dx * 30 : 0;
          const rotX = lastMove ? -dy * 24 : 0;
          c.style.transform = `perspective(calc(90 * var(--u))) translate3d(calc(${(ox * 1.1).toFixed(2)} * var(--u)), calc(${(oy * 1.1).toFixed(2)} * var(--u)), 0) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`;
          if (lastMove) {
            const px = ((mouseNX * vw - r.left) / r.width) * 100;
            const py = ((mouseNY * vh - r.top) / r.height) * 100;
            c.style.setProperty('--gx', `${px.toFixed(1)}%`);
            c.style.setProperty('--gy', `${py.toFixed(1)}%`);
          }
        });
      }

      rafId = window.requestAnimationFrame(loop);
    };

    const updateManifesto = () => {
      const el = statementRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      const vh = window.innerHeight || 860;
      const progress = Math.min(1, Math.max(0, (vh * 0.92 - top) / (vh * 0.65)));
      const litCount = Math.round(progress * wordRefs.current.length);
      wordRefs.current.forEach((span, idx) => {
        span?.classList.toggle('is-lit', idx < litCount);
      });
    };

    let statsDone = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !statsDone) {
          statsDone = true;
          statRefs.current.forEach((el) => {
            if (!el) return;
            const target = Number(el.dataset.target || '0');
            const suffix = el.dataset.suffix || '';
            if (target === 0) {
              el.textContent = `0${suffix}`;
              return;
            }
            const t0 = performance.now();
            const tickCount = (now: number) => {
              const p = Math.min(1, (now - t0) / 1300);
              const eased = 1 - Math.pow(1 - p, 3);
              el.textContent = `${Math.round(target * eased)}${suffix}`;
              if (p < 1) window.requestAnimationFrame(tickCount);
            };
            window.requestAnimationFrame(tickCount);
          });
        }
      },
      { threshold: 0.35 }
    );

    if (statsRowRef.current) obs.observe(statsRowRef.current);

    window.addEventListener('pointermove', handleMove, { passive: true });
    document.addEventListener('mouseleave', handleLeave);
    window.addEventListener('scroll', updateManifesto, { passive: true });
    updateManifesto();
    rafId = window.requestAnimationFrame(loop);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      obs.disconnect();
      window.removeEventListener('pointermove', handleMove);
      document.removeEventListener('mouseleave', handleLeave);
      window.removeEventListener('scroll', updateManifesto);
    };
  }, []);

  const featuresList = [
    {
      num: '01',
      title: 'Morning & Evening Attendance',
      desc: 'Mark sessions in seconds with a 5-second Undo toast, holiday calendar auto-skip, and automatic end-of-day absent checks.',
      badge: 'QR Door Check-In',
    },
    {
      num: '02',
      title: 'Zero-Cut UPI QR & Cash Ledger',
      desc: 'Parents pay directly to your coaching UPI ID at 0% commission. Month-wise pending arrears breakdown + 1-tap WhatsApp queue.',
      badge: '₹0 Gateway Fee',
    },
    {
      num: '03',
      title: 'Parent Sibling Switcher & Messages',
      desc: 'Parents monitor linked children under one invite code, download PDF report cards, and message tutors with important priority tags.',
      badge: 'Live Sync',
    },
    {
      num: '04',
      title: 'Student Portal, Homework & Timed Quizzes',
      desc: 'ID + 4-digit PIN access with zero fee visibility. Multi-page photo homework review, certificates shelf, and reload-safe MCQ quizzes.',
      badge: 'XP & Streaks',
    },
    {
      num: '05',
      title: 'Study Notes Vault & Co-Teacher Access',
      desc: 'Share permanent PYQ & formula PDFs with batches and invite assistant teachers with strict financial privacy lock.',
      badge: 'Multi-Tenant RLS',
    },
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
        'Co-teacher access & fee privacy lock',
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
        'The 1-tap WhatsApp reminders and dynamic UPI QR cut our fee follow-ups down to minutes. Parents pay on time and stop calling for pending fee totals.',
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
    <div className="home-ostrel overflow-x-clip min-h-screen bg-[#EBE3E2] dark:bg-[#140409] text-[#1B0D11] dark:text-[#FDF2F4]">
      <StudioCursor isDark={theme === 'dark'} accent="ruby" />

      {/* ================================================================
          HEADER: REACT BITS PILLNAV + SMOOTH CAPSULE PILL CONTROLS
         ================================================================ */}
      <header className="sticky top-0 z-40 border-b border-rose-950/10 dark:border-rose-200/10 bg-[#EBE3E2]/85 dark:bg-[#140409]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4 px-4 sm:px-6 py-2.5">
          <Link href="/" className="shrink-0 min-w-0" data-cursor="cta">
            <ClassoraLogo size="sm" variant="ruby" subtitle="Tuition & Coaching OS" hideSubtitleOnMobile />
          </Link>

          {/* Official React Bits GooeyNav with Liquid Metaball & Particle Tab Switching */}
          <div className="hidden lg:flex items-center justify-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/85 dark:bg-[#260912]/85 px-1.5 py-0.5 shadow-xs backdrop-blur-md">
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

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/contact"
              data-cursor="cta"
              className="hidden lg:inline-flex items-center rounded-full px-3.5 py-2 text-xs font-semibold text-[#52343D] dark:text-rose-200/80 hover:text-[#BE123C] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              Contact
            </Link>

            <ThemeToggle />

            {isAuthenticatedUser ? (
              <>
                <span className="hidden md:inline-flex items-center rounded-full border border-[#FBCFE8] dark:border-rose-800 bg-white/80 dark:bg-rose-950/60 px-3 py-1 text-[11px] font-semibold text-[#BE123C] dark:text-rose-300 capitalize">
                  {currentUser?.role?.replace('_', ' ')}
                </span>
                <Link
                  href={dashboardHref}
                  data-cursor="flame"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
                >
                  <span className="hidden sm:inline">My Dashboard</span>
                  <span className="sm:hidden">Dashboard</span>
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
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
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
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] text-[#1B0D11] dark:text-rose-50 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Clean Responsive Mobile Slide-Down Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="lg:hidden overflow-hidden border-t border-rose-950/10 dark:border-rose-200/10 bg-[#FAF5F5]/95 dark:bg-[#19050B]/95 backdrop-blur-xl"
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
                        className={`flex items-center justify-between rounded-full px-4 py-2.5 text-xs font-semibold border transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#BE123C] bg-[#BE123C] text-white'
                            : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] text-[#1B0D11] dark:text-rose-100'
                        }`}
                      >
                        <span>{item.label}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-rose-950/10 dark:border-rose-200/10 space-y-2">
                  {isAuthenticatedUser ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Link
                          href={dashboardHref}
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#BE123C] px-4 py-2.5 text-xs font-semibold text-white"
                        >
                          Open Dashboard ({currentUser?.role?.replace('_', ' ')})
                        </Link>
                        <button
                          type="button"
                          onClick={async () => {
                            setMobileMenuOpen(false);
                            await logout();
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-full border border-rose-300 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-semibold text-[#BE123C] cursor-pointer"
                        >
                          <LogOut className="h-3.5 w-3.5" /> Sign Out
                        </button>
                      </div>
                      <Link
                        href="/contact"
                        onClick={() => setMobileMenuOpen(false)}
                        className="w-full inline-flex items-center justify-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-4 py-2 text-xs font-semibold text-[#52343D] dark:text-rose-100"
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
                          className="rounded-full border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-2 py-2 text-[#BE123C] dark:text-rose-300"
                        >
                          Tutor Sign Up
                        </Link>
                        <Link
                          href="/join"
                          onClick={() => setMobileMenuOpen(false)}
                          className="rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-2 text-[#059669] dark:text-emerald-300"
                        >
                          Parent Join
                        </Link>
                        <Link
                          href="/student-login"
                          onClick={() => setMobileMenuOpen(false)}
                          className="rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-2 py-2 text-[#1B0D11] dark:text-rose-100"
                        >
                          Student Login
                        </Link>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Link
                          href="/login"
                          onClick={() => setMobileMenuOpen(false)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-white"
                        >
                          Log in
                        </Link>
                        <Link
                          href="/contact"
                          onClick={() => setMobileMenuOpen(false)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300"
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

      {/* ================================================================
          SECTION 1: OSTREL HERO WITH HAND + PEN & PILL CTAS
         ================================================================ */}
      <section className="ost-hero">
        {/* Layer 1: Exact 9 SVG Circuit Wire Paths + 4 Animated Crimson Pulses */}
        <svg
          ref={wireRef}
          className="ost-wire-layer"
          viewBox="0 0 1432 860"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <path
            className="ost-wire-base"
            d="M0 262 H124 Q140 262 140 278 V428 Q140 444 156 444 H296"
          />
          <path
            className="ost-wire-pulse"
            style={{ '--dur': '7s', '--delay': '-1.5s' } as CSSProperties}
            d="M0 262 H124 Q140 262 140 278 V428 Q140 444 156 444 H296"
          />
          <path className="ost-wire-base" d="M0 318 H280 Q296 318 296 334 V860" />
          <path
            className="ost-wire-base"
            d="M0 500 H70 Q86 500 86 484 V468 Q86 452 102 452 H1136"
          />
          <path
            className="ost-wire-pulse"
            style={{ '--dur': '9s', '--delay': '-4s' } as CSSProperties}
            d="M0 500 H70 Q86 500 86 484 V468 Q86 452 102 452 H1136"
          />
          <path
            className="ost-wire-base"
            d="M0 556 H98 Q114 556 114 540 V526 Q114 510 130 510 H1284 Q1300 510 1300 526 V548 Q1300 564 1316 564 H1432"
          />
          <path
            className="ost-wire-pulse"
            style={{ '--dur': '11s', '--delay': '-6s' } as CSSProperties}
            d="M0 556 H98 Q114 556 114 540 V526 Q114 510 130 510 H1284 Q1300 510 1300 526 V548 Q1300 564 1316 564 H1432"
          />
          <path className="ost-wire-base" d="M0 618 H120" />
          <path
            className="ost-wire-base"
            d="M140 606 V572 Q140 556 156 556 H1264 Q1280 556 1280 572 V606 Q1280 622 1296 622 H1432"
          />
          <path
            className="ost-wire-base"
            d="M1432 262 H1306 Q1290 262 1290 278 V428 Q1290 444 1274 444 H1136"
          />
          <path
            className="ost-wire-pulse"
            style={{ '--dur': '8s', '--delay': '-2.8s' } as CSSProperties}
            d="M1432 262 H1306 Q1290 262 1290 278 V428 Q1290 444 1274 444 H1136"
          />
          <path className="ost-wire-base" d="M1432 318 H1152 Q1136 318 1136 334 V860" />
          <path className="ost-wire-base" d="M1340 452 V484 Q1340 500 1356 500 H1432" />
        </svg>

        {/* Layer 2: Exact 8 Junction Chips */}
        <div ref={chipRef} className="ost-chip-layer" aria-hidden="true">
          <div className="ost-chip ost-chip-1">
            <i />
            <i />
          </div>
          <div className="ost-chip ost-chip-2 is-col">
            <i />
            <i />
            <i />
          </div>
          <div className="ost-chip ost-chip-3">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="ost-chip ost-chip-4">
            <i />
            <i />
            <i />
          </div>
          <div className="ost-chip ost-chip-5">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="ost-chip ost-chip-6">
            <i />
            <i />
            <i />
          </div>
          <div className="ost-chip ost-chip-7 is-circle">
            <i />
          </div>
          <div className="ost-chip ost-chip-8">
            <i />
            <i />
          </div>
        </div>

        {/* Layer 3: 3D Parallax Five-Petal Asterisk Node */}
        <div ref={nodeRef} className="ost-node" aria-hidden="true">
          <AsteriskGlyph className="h-[calc(3.2*var(--u))] w-[calc(3.2*var(--u))] text-[#1B0D11] dark:text-[#FDF2F4]" />
        </div>

        {/* Layer 5: Centered Headline + Pill CTAs */}
        <div ref={headlineRef} className="ost-headline-block">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/75 dark:bg-[#260912]/80 px-3.5 py-1 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 mb-3 sm:mb-4 shadow-xs backdrop-blur-sm">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#BE123C] text-[10px] font-bold text-white">
              B
            </span>
            <span>Built for Indian Coaching &amp; Tuition Classes</span>
          </div>

          <h1 className="ost-h1">
            <span className="ost-mask-line">
              <span style={{ '--d': '0.04s' } as CSSProperties}>Smarter</span>
            </span>{' '}
            <span className="ost-mask-line text-[var(--ost-taupe)]">
              <span style={{ '--d': '0.12s' } as CSSProperties}>Coaching</span>
            </span>
            <br />
            <span className="ost-mask-line">
              <span style={{ '--d': '0.2s' } as CSSProperties}>Management</span>
            </span>
          </h1>

          <p className="mt-3 sm:mt-4 max-w-md text-xs sm:text-base text-[var(--ost-muted)] leading-relaxed">
            Replace paper attendance registers and manual UPI chasing with one calm workspace for tutors, parents, and students.
          </p>

          {/* Non-Boxy Pill Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Magnet>
              <ClickSpark sparkColor={['#BE123C', '#E11D48', '#FDA4AF']} sparkCount={10}>
                <Link
                  href={isAuthenticatedUser ? dashboardHref : '/register'}
                  data-cursor="flame"
                  className="ruby-pill-cta text-xs sm:text-sm"
                >
                  <span>{isAuthenticatedUser ? 'Open My Dashboard' : 'Get Started Free'}</span>
                  <span className="ruby-pill-cta__dot" aria-hidden="true">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </Link>
              </ClickSpark>
            </Magnet>

            <button
              type="button"
              data-cursor="cta"
              onClick={() => scrollToSection('dashboard-showcase')}
              className="inline-flex items-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/95 dark:bg-[#260912] px-5 py-3 text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-rose-50 hover:bg-[#1B0D11] hover:text-white dark:hover:bg-[#E11D48] shadow-xs transition-all cursor-pointer"
            >
              <LayoutDashboard className="h-3.5 w-3.5 text-[#BE123C] dark:text-rose-300" />
              <span>Explore Live Dashboard</span>
            </button>
          </div>
        </div>

        {/* Layer 6: Photographic Hand Holding Burgundy & Rose-Gold Fountain Pen */}
        <div className="ost-hand-stage">
          <div className="lg:hidden absolute left-4 top-3.5 z-10 inline-flex items-center gap-1.5 rounded-full border border-rose-950/10 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-2.5 py-1 text-[10px] font-mono-num uppercase tracking-wider text-[#BE123C] dark:text-rose-300 backdrop-blur-sm">
            <span>✻</span>
            <span>Class Register OS</span>
          </div>
          <div ref={handWrapRef} className="ost-hand-wrap">
            <div ref={handTiltRef} className="w-full h-full">
              <ChromaHandPen className="ost-hand-canvas" />
            </div>
          </div>
        </div>

        {/* Layer 7: Bottom-Left Two-Tone Editorial /Info/ Block */}
        <div ref={infoRef} className="ost-info-block">
          <div className="inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-wider text-[var(--ost-muted)]">
            <AsteriskGlyph className="h-3 w-3 text-[#BE123C] dark:text-[#FB7185]" />
            <span>/Info/</span>
          </div>
          <p className="ost-info-para">
            BatchFlow helps tuition owners automate daily attendance, gain real-time visibility into{' '}
            <span className="text-[var(--ost-dim)]">
              fee collections, and keep parents updated effortlessly.
            </span>
          </p>
        </div>

        {/* Layer 8: Bottom-Right Two 3D Tilt Finance / Fee Donut Cards */}
        <div className="ost-cards">
          <div ref={card1Ref} className="ost-fcard" data-tilt="true" data-cursor="card">
            <div className="ost-fcard-glare" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-[#FDF2F4]">Pending Dues</div>
                <div className="text-[11px] text-[#C49FA9] mt-0.5">Current Month Ledger</div>
              </div>
              <div className="flex items-center gap-1 font-mono-num text-[10px]">
                <span className="rounded-full bg-[#F8EBEE] text-[#260912] px-2 py-0.5 font-semibold">
                  Queue
                </span>
                <span className="rounded-full bg-[#BE123C] text-white px-2 py-0.5 font-semibold">
                  Total
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono-num text-lg sm:text-xl font-semibold">₹18,400</span>
              <span className="font-mono-num rounded-full bg-[#BE123C] px-2 py-0.5 text-[10px] font-medium text-white">
                ↘ 10.5%
              </span>
            </div>

            <div className="flex items-end justify-between gap-3">
              <svg viewBox="0 0 68 68" className="w-12 h-12 sm:w-14 sm:h-14 shrink-0">
                <circle cx="34" cy="34" r="26" fill="none" stroke="#F8EBEE" strokeWidth="10" />
                <circle
                  className="ost-donut-arc"
                  style={{ '--offset': 64 } as CSSProperties}
                  cx="34"
                  cy="34"
                  r="26"
                  fill="none"
                  stroke="#98737D"
                  strokeWidth="10"
                  transform="rotate(-90 34 34)"
                />
              </svg>
              <div className="flex-1 space-y-1 text-[10px] text-[#D7B9C1]">
                <div className="flex justify-between">
                  <span>10th Std Batch</span>
                  <span className="font-mono-num text-white">₹11,200</span>
                </div>
                <div className="flex justify-between">
                  <span>12th Science</span>
                  <span className="font-mono-num text-white">₹5,400</span>
                </div>
                <div className="flex justify-between">
                  <span>New Joiners</span>
                  <span className="font-mono-num text-white">₹1,800</span>
                </div>
              </div>
            </div>
          </div>

          <div ref={card2Ref} className="ost-fcard" data-tilt="true" data-cursor="card">
            <div className="ost-fcard-glare" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-[#FDF2F4]">Fees Collected</div>
                <div className="text-[11px] text-[#C49FA9] mt-0.5">Direct UPI &amp; Cash</div>
              </div>
              <div className="flex items-center gap-1 font-mono-num text-[10px]">
                <span className="rounded-full bg-[#F8EBEE] text-[#260912] px-2 py-0.5 font-semibold">
                  0% Cut
                </span>
                <span className="rounded-full bg-[#BE123C] text-white px-2 py-0.5 font-semibold">
                  Verified
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono-num text-lg sm:text-xl font-semibold">₹1,48,500</span>
              <span className="font-mono-num rounded-full bg-[#059669] px-2 py-0.5 text-[10px] font-medium text-white">
                ↗ 9.5%
              </span>
            </div>

            <div className="flex items-end justify-between gap-3">
              <svg viewBox="0 0 68 68" className="w-12 h-12 sm:w-14 sm:h-14 shrink-0">
                <circle cx="34" cy="34" r="26" fill="none" stroke="#F8EBEE" strokeWidth="10" />
                <circle
                  className="ost-donut-arc"
                  style={{ '--offset': 48 } as CSSProperties}
                  cx="34"
                  cy="34"
                  r="26"
                  fill="none"
                  stroke="#98737D"
                  strokeWidth="10"
                  transform="rotate(-90 34 34)"
                />
              </svg>
              <div className="flex-1 space-y-1 text-[10px] text-[#D7B9C1]">
                <div className="flex justify-between">
                  <span>UPI Direct</span>
                  <span className="font-mono-num text-white">₹1,06,000</span>
                </div>
                <div className="flex justify-between">
                  <span>Cash Verified</span>
                  <span className="font-mono-num text-white">₹34,500</span>
                </div>
                <div className="flex justify-between">
                  <span>Installments</span>
                  <span className="font-mono-num text-white">₹8,000</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          SECTION 2: DEEP OXBLOOD ABOUT US MANIFESTO + COUNT-UP STATS
         ================================================================ */}
      <section className="ost-about">
        <div className="ost-about-pill font-mono-num uppercase tracking-wider">
          <AsteriskGlyph className="h-3.5 w-3.5 text-[#BE123C]" />
          <span>About BatchFlow</span>
        </div>

        <p ref={statementRef} className="ost-statement px-4">
          <span className="ost-st-word is-lit">BatchFlow</span>
          <span className="ost-tile-cluster" data-cursor="cta" aria-hidden="true">
            <span className="ost-cluster-tile ost-cluster-tile--1 bg-[#3F1824] text-[#FDA4AF]">
              <AsteriskGlyph className="h-[0.42em] w-[0.42em]" />
            </span>
            <span className="ost-cluster-tile ost-cluster-tile--2 bg-[#BE123C] text-white">
              <AsteriskGlyph className="h-[0.42em] w-[0.42em]" />
            </span>
            <span className="ost-cluster-tile ost-cluster-tile--3 bg-[#F8EBEE] text-[#260912]">
              <AsteriskGlyph className="h-[0.42em] w-[0.42em]" />
            </span>
          </span>{' '}
          {MANIFESTO_WORDS.map((word, idx) => (
            <React.Fragment key={`${word}-${idx}`}>
              <span
                ref={(el) => {
                  wordRefs.current[idx] = el;
                }}
                className="ost-st-word"
              >
                {word}
              </span>{' '}
            </React.Fragment>
          ))}
        </p>

        {/* 3-Column Hairline Count-Up Stats */}
        <div
          ref={statsRowRef}
          className="mx-auto max-w-5xl px-6 mt-16 sm:mt-24 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#F8EBEE]/30"
        >
          <div className="py-6 sm:py-2 sm:px-6">
            <div className="tabular-nums text-4xl sm:text-5xl font-medium tracking-tight text-[#FDF2F4]">
              <span
                ref={(el) => {
                  statRefs.current[0] = el;
                }}
                data-target="500"
                data-suffix="+"
              >
                0+
              </span>
            </div>
            <p className="mt-2 text-sm sm:text-base text-[#C6AAB1]">Batches &amp; Registers Digitized</p>
          </div>

          <div className="py-6 sm:py-2 sm:px-6">
            <div className="tabular-nums text-4xl sm:text-5xl font-medium tracking-tight text-[#FDF2F4]">
              <span
                ref={(el) => {
                  statRefs.current[1] = el;
                }}
                data-target="80"
                data-suffix="%"
              >
                0%
              </span>
            </div>
            <p className="mt-2 text-sm sm:text-base text-[#C6AAB1]">Faster Fee Follow-Ups</p>
          </div>

          <div className="py-6 sm:py-2 sm:px-6">
            <div className="tabular-nums text-4xl sm:text-5xl font-medium tracking-tight text-[#FDF2F4]">
              ₹
              <span
                ref={(el) => {
                  statRefs.current[2] = el;
                }}
                data-target="0"
                data-suffix=""
              >
                0
              </span>
            </div>
            <p className="mt-2 text-sm sm:text-base text-[#C6AAB1]">Commission on Student UPI Fees</p>
          </div>
        </div>
      </section>

      {/* ================================================================
          SECTION 3: PREVIOUS BATCHFLOW DASHBOARD + LIVE PREVIEW (RUBY)
         ================================================================ */}
      <section
        id="dashboard-showcase"
        className="scroll-mt-20 py-16 sm:py-20 px-4 sm:px-6 bg-[#FAF5F5] dark:bg-[#140409] border-b border-rose-950/10 dark:border-rose-200/10"
      >
        <div className="mx-auto max-w-7xl space-y-12">
          {/* Header + Previous Dashboard Mockup Perfected in Ruby Editorial */}
          <div className="grid gap-10 lg:grid-cols-12 items-center">
            <div className="lg:col-span-5 space-y-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/60 dark:border-rose-800/60 bg-white dark:bg-[#260912] px-3.5 py-1 text-xs font-semibold text-[#BE123C] dark:text-rose-300">
                <Sparkles className="h-3.5 w-3.5" /> Tutor Workspace Dashboard
              </span>

              <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1B0D11] dark:text-[#FDF2F4] leading-tight">
                Your entire coaching hub, structured like a{' '}
                <span className="font-ost-italic text-[#BE123C] dark:text-[#FB7185]">command center.</span>
              </h2>

              <p className="text-sm text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
                Familiar BatchFlow layout — sidebar navigation, instant KPI counters, 14-day attendance trend chart, and live WhatsApp parent alerts — refined with crisp Ruby Editorial readability.
              </p>

              {isAuthenticatedUser ? (
                <div className="rounded-2xl border border-emerald-300/70 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Signed in as <strong>{currentUser?.full_name}</strong>
                    {activeTuition ? ` · ${activeTuition.name}` : ''}
                  </span>
                  <Link
                    href={dashboardHref}
                    className="rounded-full bg-[#059669] px-3.5 py-1.5 font-semibold text-white hover:bg-[#047857] transition-colors"
                  >
                    Continue to Workspace →
                  </Link>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href="/register"
                    data-cursor="flame"
                    className="inline-flex items-center gap-2 rounded-full bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-3 text-xs sm:text-sm font-semibold text-white shadow-sm transition-all"
                  >
                    <span>Launch Free Workspace</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/join"
                    data-cursor="cta"
                    className="inline-flex items-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-5 py-3 text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 dark:hover:bg-[#350D1A] transition-colors"
                  >
                    <span>Parent Invite Code</span>
                  </Link>
                </div>
              )}
            </div>

            {/* Upgraded Previous App Dashboard Mockup (Preserving exact sidebar + 4 KPIs + Trend Chart + WA Feed) */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-7"
            >
              <div className="ruby-liquid-glass rounded-3xl overflow-hidden">
                <div className="grid grid-cols-1 sm:grid-cols-12">
                  {/* Deep Oxblood Sidebar Rail (Compact Horizontal Nav on Mobile < sm) */}
                  <div className="sm:col-span-4 md:col-span-3 bg-[#260912] text-rose-100 p-3.5 flex flex-col justify-between gap-3 sm:min-h-[340px]">
                    <div className="space-y-3 sm:space-y-4">
                      <div className="flex items-center justify-between sm:justify-start gap-2 px-1">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#E11D48] text-[11px] font-bold text-white">
                            B
                          </span>
                          <span className="text-xs font-semibold text-white truncate">BatchFlow</span>
                        </div>
                        <span className="sm:hidden rounded-full bg-white/10 px-2.5 py-1 text-[10px] text-rose-200">
                          ₹0 Cut
                        </span>
                      </div>

                      <div className="flex flex-wrap sm:flex-col gap-1 text-[11px]">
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
                            className={`flex items-center gap-1.5 sm:gap-2 rounded-full px-2.5 py-1.5 transition-colors ${
                              row.active
                                ? 'bg-[#E11D48] text-white font-semibold shadow-xs'
                                : 'text-rose-200/75'
                            }`}
                          >
                            {row.icon}
                            <span className="truncate">{row.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="hidden sm:block rounded-full bg-white/10 px-2.5 py-1.5 text-[10px] text-rose-200 text-center">
                      ₹0 Operational Cost
                    </div>
                  </div>

                  {/* Clean Ruby Editorial Workspace Panel */}
                  <div className="sm:col-span-8 md:col-span-9 p-4 space-y-3.5 bg-[#FAF5F5]/75 dark:bg-[#19050B]">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#1B0D11] dark:text-white">
                        Dashboard
                      </span>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-2.5 py-1 font-medium text-[#5E454C] dark:text-rose-200">
                          Today · Live
                        </span>
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#FFE4E6] text-[#BE123C] font-bold">
                          BF
                        </span>
                      </div>
                    </div>

                    {/* 4 Crisp KPI Tiles */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-2.5">
                        <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">Students</p>
                        <p className="mt-1 text-base font-bold font-mono-num text-[#1B0D11] dark:text-white">
                          248
                        </p>
                      </div>
                      <div className="rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-2.5">
                        <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">Attendance</p>
                        <p className="mt-1 text-base font-bold font-mono-num text-[#059669]">
                          92%
                        </p>
                      </div>
                      <div className="rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-2.5">
                        <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">Collected</p>
                        <p className="mt-1 text-sm font-bold font-mono-num text-[#BE123C] dark:text-[#FB7185]">
                          ₹3,42,000
                        </p>
                      </div>
                      <div className="rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-2.5">
                        <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">WA Alerts</p>
                        <p className="mt-1 text-base font-bold font-mono-num text-[#1B0D11] dark:text-white">
                          128
                        </p>
                      </div>
                    </div>

                    {/* Trend Chart + Parent Updates Feed */}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-3">
                        <div className="flex items-center justify-between text-[10px] mb-2">
                          <span className="font-semibold text-[#1B0D11] dark:text-white">
                            Attendance Trend
                          </span>
                          <span className="text-[#BE123C] dark:text-[#FB7185] font-medium">
                            Last 14 days
                          </span>
                        </div>
                        <svg viewBox="0 0 180 65" className="w-full h-16 overflow-visible">
                          <defs>
                            <linearGradient id="rubyTrendFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#E11D48" stopOpacity="0.24" />
                              <stop offset="100%" stopColor="#E11D48" stopOpacity="0.0" />
                            </linearGradient>
                          </defs>
                          <path
                            d="M4 50 L36 38 L68 42 L100 28 L132 30 L172 14 L172 62 L4 62 Z"
                            fill="url(#rubyTrendFill)"
                          />
                          <path
                            d="M4 50 L36 38 L68 42 L100 28 L132 30 L172 14"
                            fill="none"
                            stroke="#E11D48"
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
                              stroke="#E11D48"
                              strokeWidth="2"
                            />
                          ))}
                        </svg>
                      </div>

                      <div className="rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-3 space-y-2">
                        <p className="text-[10px] font-semibold text-[#1B0D11] dark:text-white">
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
                              <span className="truncate font-medium text-[#1B0D11] dark:text-rose-100">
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
              </div>
            </motion.div>
          </div>

          {/* Interactive Live Product Preview Sandbox (Tab Switcher + Clickable Attendance + Donut) */}
          <div className="ruby-liquid-glass rounded-3xl p-5 sm:p-8 grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/60 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-1 text-xs font-semibold text-[#BE123C] dark:text-rose-300">
                Interactive Workflow Sandbox
              </span>
              <h3 className="text-xl sm:text-2xl font-semibold text-[#1B0D11] dark:text-white">
                Try live attendance &amp; ledger states before signing up
              </h3>
              <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
                Switch tabs on the right and click any student row to watch attendance percentages and WhatsApp receipts update instantaneously.
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <Link
                  href="/register"
                  data-cursor="flame"
                  className="inline-flex items-center justify-between rounded-full bg-[#BE123C] hover:bg-[#9F1239] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors"
                >
                  <span>Tutor Sign Up</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/join"
                  data-cursor="cta"
                  className="inline-flex items-center justify-between rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-4 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 transition-colors"
                >
                  <span>Parent Join</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#BE123C]" />
                </Link>
                <Link
                  href="/login"
                  data-cursor="cta"
                  className="inline-flex items-center justify-between rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-4 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 transition-colors"
                >
                  <span>Account Login</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#BE123C]" />
                </Link>
                <Link
                  href="/student-login"
                  data-cursor="cta"
                  className="inline-flex items-center justify-between rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-4 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 transition-colors"
                >
                  <span>Student PIN</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#BE123C]" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-[#FAF5F5] dark:bg-[#140409] p-4 grid gap-4 sm:grid-cols-12">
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
                      onClick={() => setPreviewTab(tabItem.key)}
                      className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        previewTab === tabItem.key
                          ? 'bg-[#BE123C] text-white shadow-xs'
                          : 'text-[#5E454C] dark:text-rose-200/70 hover:bg-white dark:hover:bg-[#260912]'
                      }`}
                    >
                      {tabItem.icon}
                      <span>{tabItem.label}</span>
                    </button>
                  ))}
                </div>

                <div className="sm:col-span-9 rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-white dark:bg-[#260912] p-4">
                  {previewTab === 'attendance' && (
                    <div className="grid gap-4 sm:grid-cols-12 items-center">
                      <div className="sm:col-span-8 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-[#1B0D11] dark:text-white">
                            Click any row to toggle attendance
                          </p>
                          <span className="rounded-full bg-rose-50 dark:bg-rose-950 px-2.5 py-0.5 text-[10px] font-semibold text-[#BE123C] dark:text-rose-300">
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
                              className="w-full flex items-center justify-between rounded-full border border-rose-950/10 dark:border-rose-200/10 px-3 py-2 text-left text-xs hover:border-[#BE123C] transition cursor-pointer"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-950 text-[10px] font-bold text-[#BE123C] dark:text-rose-300">
                                  {row.initials}
                                </span>
                                <span className="font-medium text-[#1B0D11] dark:text-white truncate">
                                  {row.name}
                                </span>
                              </span>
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

                      <div className="sm:col-span-4 flex flex-col items-center justify-center rounded-2xl border border-rose-950/10 dark:border-rose-200/10 bg-[#FAF5F5] dark:bg-[#19050B] p-4">
                        <div className="relative h-24 w-24 flex items-center justify-center">
                          <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90">
                            <circle
                              cx="40"
                              cy="40"
                              r="34"
                              fill="none"
                              stroke="#E7D4D9"
                              strokeWidth="7"
                              className="dark:stroke-rose-950"
                            />
                            <motion.circle
                              cx="40"
                              cy="40"
                              r="34"
                              fill="none"
                              stroke="#E11D48"
                              strokeWidth="7"
                              strokeLinecap="round"
                              strokeDasharray={ringCircumference}
                              animate={{ strokeDashoffset: ringDashOffset }}
                              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
                            />
                          </svg>
                          <span className="absolute font-mono-num text-lg font-bold text-[#1B0D11] dark:text-white">
                            {showcasePercent}%
                          </span>
                        </div>
                        <p className="mt-2 text-xs font-semibold text-[#1B0D11] dark:text-white">
                          Attendance
                        </p>
                        <p className="text-[10px] text-[#765F66] dark:text-rose-200/70">
                          {showcasePresentCount} of {showcaseRows.length} present
                        </p>
                      </div>
                    </div>
                  )}

                  {previewTab === 'fees' && (
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-[#1B0D11] dark:text-white">
                        Zero-Fee UPI QR + Cash Ledger Preview
                      </p>
                      {[
                        { name: 'Aarav Deshmukh', mode: 'UPI · 4821', status: 'Paid', amount: '₹1,500' },
                        { name: 'Riya Sharma', mode: 'Cash · Pickup Note', status: 'Paid', amount: '₹1,800' },
                        { name: 'Kabir Verma', mode: 'Previous Arrears + Dec', status: 'Unpaid', amount: '₹3,000' },
                      ].map((row) => (
                        <div
                          key={row.name}
                          className="flex items-center justify-between rounded-2xl border border-rose-950/10 dark:border-rose-200/10 px-3 py-2 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[#1B0D11] dark:text-white">{row.name}</p>
                            <p className="text-[11px] text-[#765F66] dark:text-rose-200/70">{row.mode}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono-num font-bold text-[#1B0D11] dark:text-white">{row.amount}</p>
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

                  {previewTab === 'updates' && (
                    <div className="space-y-3 text-xs">
                      <p className="font-semibold text-[#1B0D11] dark:text-white">
                        Pre-formatted WhatsApp Queue (₹0 API cost)
                      </p>
                      <div className="rounded-2xl bg-[#ECFDF5] dark:bg-emerald-950/40 border border-[#A7F3D0] dark:border-emerald-800 p-3.5 text-[#065F46] dark:text-emerald-200 space-y-1">
                        <p className="font-semibold">*Fee Reminder — Apex Coaching Classes*</p>
                        <p>
                          Dear Parent, tuition fee for *Kabir Verma* (10th Std) is pending: *₹3,000* (includes ₹1,500 previous arrears). Pay via UPI ID: apexcoaching@okaxis or Cash.
                        </p>
                      </div>
                      <Link
                        href="/register"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" /> Set Up Fee Queue Free
                      </Link>
                    </div>
                  )}

                  {previewTab === 'reports' && (
                    <div className="space-y-3 text-xs">
                      <p className="font-semibold text-[#1B0D11] dark:text-white">
                        Client-Side Branded PDF Report Cards &amp; Receipts
                      </p>
                      <p className="text-[#5E454C] dark:text-rose-200/75">
                        Instant downloads with zero server costs — displays attendance %, subject marks table, Cash vs. UPI mode, and UTR last 4 digits.
                      </p>
                      <Link
                        href="/register"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#BE123C] px-4 py-2 text-xs font-semibold text-white"
                      >
                        <FileText className="h-3.5 w-3.5" /> Start Generating PDFs Free
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          SECTION 4: DEDICATED ROLE PORTALS + HAIRLINE WORKFLOW LEDGER
         ================================================================ */}
      <section
        id="portals"
        className="scroll-mt-20 py-16 px-4 sm:px-6 bg-white dark:bg-[#19050B] border-b border-rose-950/10 dark:border-rose-200/10"
      >
        <div className="mx-auto max-w-7xl space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/60 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-1 text-xs font-semibold text-[#BE123C] dark:text-rose-300">
              Choose Your Portal
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#1B0D11] dark:text-white">
              Dedicated Sign Up &amp; Login for Every Role
            </h2>
            <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
              Tutors create classes, Parents connect via Tutor Invite Code, and Students log in with a Tutor-issued ID &amp; 4-digit PIN.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {/* Tutor Portal */}
            <div className="ruby-liquid-glass rounded-3xl p-6 flex flex-col justify-between gap-5 transition-transform duration-300 hover:-translate-y-1">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FFE4E6] dark:bg-rose-950 text-[#BE123C] dark:text-rose-300">
                    <LayoutDashboard className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-rose-300/60 dark:border-rose-700 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#BE123C] dark:text-rose-300">
                    Class Owner
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#1B0D11] dark:text-white">
                  Tutor / Coaching Class
                </h3>
                <p className="text-xs leading-relaxed text-[#5E454C] dark:text-rose-200/75">
                  Launch an isolated workspace for your tuition or institute. Manage students, Morning/Evening attendance, Cash &amp; zero-fee UPI fees, and WhatsApp alerts.
                </p>
              </div>
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/register"
                    data-cursor="flame"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#9F1239] px-3 py-2.5 text-xs font-semibold text-white transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Tutor Sign Up
                  </Link>
                  <Link
                    href="/login?portal=tutor"
                    data-cursor="cta"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 transition-colors"
                  >
                    Tutor Login
                  </Link>
                </div>
                <p className="text-[11px] text-[#765F66] dark:text-rose-200/65">
                  Includes free public mini-site &amp; Parent Invite Code.
                </p>
              </div>
            </div>

            {/* Parent Portal */}
            <div className="ruby-liquid-glass rounded-3xl p-6 flex flex-col justify-between gap-5 transition-transform duration-300 hover:-translate-y-1">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#ECFDF5] dark:bg-emerald-950 text-[#059669] dark:text-emerald-300">
                    <Users className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-emerald-300/60 dark:border-emerald-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#059669] dark:text-emerald-300">
                    Invite Code
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#1B0D11] dark:text-white">
                  Parent / Guardian Portal
                </h3>
                <p className="text-xs leading-relaxed text-[#5E454C] dark:text-rose-200/75">
                  Check daily attendance, view homework photos, switch siblings under one login, pay fees directly via UPI QR or Cash, and download PDF receipts.
                </p>
              </div>
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/join"
                    data-cursor="cta"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1B0D11] hover:bg-[#35141E] dark:bg-white dark:hover:bg-rose-100 px-3 py-2.5 text-xs font-semibold text-white dark:text-[#1B0D11] transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Parent Sign Up
                  </Link>
                  <Link
                    href="/login?portal=parent"
                    data-cursor="cta"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-emerald-50 transition-colors"
                  >
                    Parent Login
                  </Link>
                </div>
                <p className="text-[11px] text-[#765F66] dark:text-rose-200/65">
                  Sign up using the Class Invite Code shared by your tutor.
                </p>
              </div>
            </div>

            {/* Student Portal */}
            <div className="ruby-liquid-glass rounded-3xl p-6 flex flex-col justify-between gap-5 transition-transform duration-300 hover:-translate-y-1">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#FFE4E6] dark:bg-rose-950 text-[#BE123C] dark:text-rose-300">
                    <GraduationCap className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-rose-300/60 dark:border-rose-700 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#BE123C] dark:text-rose-300">
                    ID + 4-Digit PIN
                  </span>
                </div>
                <h3 className="text-lg font-semibold text-[#1B0D11] dark:text-white">
                  Student Portal
                </h3>
                <p className="text-xs leading-relaxed text-[#5E454C] dark:text-rose-200/75">
                  Access assigned homework, whiteboard notes, interactive MCQ exit quizzes, streaks &amp; certificates, and test marks with strict zero fee visibility.
                </p>
              </div>
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/student-login"
                    data-cursor="cta"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#9F1239] hover:bg-[#881337] px-3 py-2.5 text-xs font-semibold text-white transition-colors"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Student Login
                  </Link>
                  <Link
                    href="/student-login?tab=access"
                    data-cursor="cta"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-rose-50 transition-colors"
                  >
                    Get ID &amp; PIN
                  </Link>
                </div>
                <p className="text-[11px] text-[#765F66] dark:text-rose-200/65">
                  Student IDs &amp; PINs are issued inside your Tutor&apos;s Student tab.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Numbered Hairline Capabilities Ledger (Non-AI Card-Free Design) */}
      <section
        id="features"
        className="scroll-mt-20 py-16 px-4 sm:px-6 bg-[#FAF5F5] dark:bg-[#140409] border-b border-rose-950/10 dark:border-rose-200/10"
      >
        <div className="mx-auto max-w-7xl space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <span className="font-mono-num text-xs uppercase tracking-wider text-[#BE123C] dark:text-[#FB7185]">
                02 / Daily Operations
              </span>
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#1B0D11] dark:text-white">
                Built around real tuition workflows — zero clutter
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 max-w-md">
              Built for KG–10th home tutors, 11th–12th Jr. Colleges, JEE/NEET coaching institutes, and college courses.
            </p>
          </div>

          <div className="divide-y divide-rose-950/10 dark:divide-rose-200/10 border-y border-rose-950/10 dark:border-rose-200/10">
            {featuresList.map((feat) => (
              <div
                key={feat.num}
                className="py-5 grid grid-cols-1 md:grid-cols-[72px_290px_1fr_auto] gap-3 md:items-center hover:bg-white/60 dark:hover:bg-white/[0.02] px-2 transition-colors"
              >
                <span className="font-mono-num text-xs font-semibold text-[#BE123C] dark:text-[#FB7185]">
                  {feat.num}
                </span>
                <h3 className="text-base sm:text-lg font-semibold text-[#1B0D11] dark:text-white">
                  {feat.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
                  {feat.desc}
                </p>
                <span className="font-mono-num rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-1 text-[11px] font-semibold text-[#1B0D11] dark:text-rose-200 w-fit">
                  {feat.badge}
                </span>
              </div>
            ))}
          </div>

          {/* Zero Hardcoded Levels Strip */}
          <div className="pt-2 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#BE123C] dark:text-[#FB7185]">
              Customizable Per Tenant · Dynamic Levels
            </p>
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
                  className="rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3.5 py-1.5 text-xs font-medium text-[#1B0D11] dark:text-rose-100"
                >
                  {badge}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================
          SECTION 5: PRICING (₹0 / ₹399 / ₹999) + TESTIMONIALS + FOOTER
         ================================================================ */}
      <section
        id="pricing"
        className="scroll-mt-20 py-16 sm:py-20 px-4 sm:px-6 bg-white dark:bg-[#19050B] border-b border-rose-950/10 dark:border-rose-200/10"
      >
        <div className="mx-auto max-w-6xl space-y-10">
          <div className="text-center space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/60 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-1 text-xs font-semibold text-[#BE123C] dark:text-rose-300">
              Simple, transparent pricing
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#1B0D11] dark:text-white">
              Choose a plan that fits your class
            </h2>
            <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
              Start free with zero payment gateway deductions — upgrade only as your batches grow.
            </p>
          </div>

          <AnimatedContent className="grid gap-6 lg:grid-cols-3" stagger={0.06} distance={24} threshold={0.05}>
            {pricingPlans.map((plan) => (
              <div
                key={plan.name}
                className={`relative rounded-3xl p-6 sm:p-7 flex flex-col justify-between transition-transform duration-300 hover:-translate-y-1 ${
                  plan.highlight
                    ? 'ruby-liquid-glass ruby-liquid-glass--dark text-[#FDF2F4] ring-1 ring-[#FB7185]/40'
                    : 'ruby-liquid-glass text-[#1B0D11] dark:text-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold">{plan.name}</h3>
                    {plan.highlight && (
                      <span className="rounded-full bg-[#E11D48] px-3 py-1 text-[11px] font-semibold text-white shadow-sm inline-flex items-center gap-1 shrink-0">
                        <Sparkles className="h-3 w-3" /> Most Popular
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs mt-1.5 ${
                      plan.highlight ? 'text-rose-200/80' : 'text-[#5E454C] dark:text-rose-200/70'
                    }`}
                  >
                    {plan.desc}
                  </p>
                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-4xl font-bold tabular-nums tracking-tight">{plan.price}</span>
                    <span
                      className={`text-sm ${
                        plan.highlight ? 'text-rose-200/75' : 'text-[#765F66] dark:text-rose-200/65'
                      }`}
                    >
                      {plan.period}
                    </span>
                  </div>
                  <ul
                    className={`mt-6 space-y-2.5 text-sm ${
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
                      : 'border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] text-[#1B0D11] dark:text-white hover:bg-rose-50 dark:hover:bg-[#350D1A]'
                  }`}
                >
                  <span>{plan.cta}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            ))}
          </AnimatedContent>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-16 px-4 sm:px-6 bg-[#FAF5F5] dark:bg-[#140409] border-b border-rose-950/10 dark:border-rose-200/10">
        <div className="mx-auto max-w-7xl grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-4 space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/60 dark:border-rose-800 bg-white dark:bg-[#260912] px-3 py-1 text-xs font-semibold text-[#BE123C] dark:text-rose-300">
              Trusted by coaching classes
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#1B0D11] dark:text-white leading-tight">
              Loved by teachers and institute owners
            </h2>
            <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
              Tutors across school tuitions, Jr. Colleges, and test academies run daily batches cleanly on BatchFlow.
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
                className="ruby-liquid-glass rounded-3xl p-5 flex flex-col justify-between gap-4 transition-transform duration-300 hover:-translate-y-1"
              >
                <div className="space-y-2">
                  <span className="font-ost-italic text-3xl leading-none text-[#BE123C]/50">“</span>
                  <p className="text-xs leading-relaxed text-[#4B3239] dark:text-rose-100/85">
                    {t.quote}
                  </p>
                </div>
                <div className="pt-3 border-t border-rose-950/10 dark:border-rose-200/10">
                  <p className="text-xs font-semibold text-[#1B0D11] dark:text-white">{t.name}</p>
                  <p className="text-[11px] text-[#765F66] dark:text-rose-200/70">{t.role}</p>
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

      {/* Unified Deep Oxblood Liquid-Glass Closing Section + Architectural Footer */}
      <footer className="bg-[#260912] border-t border-rose-200/12 text-[#FDF2F4]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-14 sm:pt-20 pb-12">
          <div className="ruby-liquid-glass ruby-liquid-glass--dark rounded-[28px] px-6 py-12 sm:px-12 sm:py-16 text-center">
            <div
              className="pointer-events-none absolute inset-0 opacity-45"
              style={{
                background:
                  'radial-gradient(600px circle at 50% 0%, rgba(251, 113, 133, 0.22), transparent 70%)',
              }}
            />

            <div className="relative z-10 max-w-2xl mx-auto space-y-5">
              <h2 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.04]">
                Ready to simplify your{' '}
                <span className="font-ost-italic font-normal text-[#FDA4AF]">class management?</span>
              </h2>
              <p className="text-sm sm:text-base text-rose-100/75 max-w-xl mx-auto leading-relaxed">
                Start using BatchFlow today — multi-tenant, zero commission fees, and tailored for Indian tuition &amp; coaching institutes.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Magnet>
                  <ClickSpark sparkColor={['#FFFFFF', '#FDA4AF', '#E11D48']} sparkCount={10}>
                    <Link
                      href={isAuthenticatedUser ? dashboardHref : '/register'}
                      data-cursor="flame"
                      className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#260912] shadow-md hover:bg-rose-50 transition-colors"
                    >
                      <span>{isAuthenticatedUser ? 'Open My Dashboard' : 'Start Free'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </ClickSpark>
                </Magnet>
                <Link
                  href="/contact"
                  data-cursor="cta"
                  className="inline-flex items-center gap-2 rounded-full border border-rose-200/25 bg-white/[0.06] px-6 py-3 text-sm font-semibold text-white hover:bg-white/[0.14] transition-colors"
                >
                  <Users className="h-4 w-4" />
                  <span>Contact Support</span>
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-rose-200/10 px-4 sm:px-6 py-7">
          <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-rose-200/75">
            <div className="flex items-center gap-3">
              <ClassoraLogo
                size="sm"
                variant="ruby"
                className="[&_div>span:first-child]:!text-white [&_div>span:first-child>span]:!text-[#FB7185]"
              />
              <span className="hidden sm:inline text-rose-200/30">·</span>
              <span className="inline-flex items-center gap-1.5 text-xs text-rose-200/80">
                <ShieldCheck className="h-3.5 w-3.5 text-[#34D399]" />
                Strict Multi-Tenant RLS Isolation
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5 text-xs">
              <Link href="/register" className="hover:text-white transition-colors">
                Tutor Sign Up
              </Link>
              <Link href="/join" className="hover:text-white transition-colors">
                Parent Join (Invite Code)
              </Link>
              <Link href="/login" className="hover:text-white transition-colors">
                Tutor / Parent Login
              </Link>
              <Link href="/student-login" className="hover:text-white transition-colors">
                Student Login (ID &amp; PIN)
              </Link>
              <Link href="/contact" className="text-[#FDA4AF] hover:text-white font-semibold transition-colors">
                Contact Us
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
