'use client';

import React, { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  CheckCircle,
  Copy,
  EnvelopeSimple,
  Globe,
  List,
  PaperPlaneTilt,
  ShieldCheck,
  SignOut,
  Star,
  WhatsappLogo,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import TiltedCard from '@/components/TiltedCard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { AscendAtmosphereCanvas } from '@/components/contact/AscendAtmosphereCanvas';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { CurtainReveal } from '@/components/contact/CurtainReveal';
import { RubyMobileDrawer, type MobileNavEntry } from '@/components/home/RubyMobileDrawer';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { ClickSpark, GooeyNav, Magnet } from '@/components/reactbits';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { OdometerNumber } from '@/components/ui/OdometerNumber';
import { getLocalTimeHHMM, WORKSPACE_TIMEZONE } from '@/lib/attendance-eod';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';

const EASE_ASC: [number, number, number, number] = [0.22, 0.7, 0.2, 1];
const SUPPORT_EMAIL = 'zariwalafaisal@gmail.com';
const SUPPORT_WHATSAPP_DIGITS = '918879606491';
const SUPPORT_PHONE_DISPLAY = '+91 88796 06491';

interface SubmittedContactResult {
  ticketId: string;
  name: string;
  phone: string;
  email: string;
  topic: string;
  instituteName: string;
  message: string;
  emailDelivered: boolean;
  savedToDb: boolean;
  recipientEmail: string;
}

const TOPIC_OPTIONS = [
  {
    id: 'launch',
    label: 'New class setup',
    topicValue: 'New Coaching Class Onboarding',
    placeholder: 'Tell us your standards (e.g. 8th–10th, 11th–12th) or setup question...',
  },
  {
    id: 'upgrade',
    label: 'Pro / Institute',
    topicValue: 'Pro / Institute Plan Upgrade',
    placeholder: 'Share expected student count, batches, or custom institute question...',
  },
  {
    id: 'migration',
    label: 'Data import',
    topicValue: 'Bulk Student Migration',
    placeholder: 'Rough student count and current register / Excel format...',
  },
  {
    id: 'access',
    label: 'Portal help',
    topicValue: 'Parent / Student Access Help',
    placeholder: 'Share your class name, mobile number, or sign-in issue...',
  },
  {
    id: 'support',
    label: 'Support',
    topicValue: 'Technical Support',
    placeholder: 'Describe what screen you were on and how we can help...',
  },
] as const;

function computeIstDeskState(hhmm: string | null): { isOpen: boolean; statusText: string } {
  if (!hhmm) {
    return { isOpen: true, statusText: 'Desk open · 9:00 AM – 9:00 PM IST' };
  }
  const hour = Number.parseInt(hhmm.slice(0, 2), 10);
  const isOpen = Number.isFinite(hour) && hour >= 9 && hour < 21;
  return isOpen
    ? { isOpen: true, statusText: `Desk open · ${hhmm} IST` }
    : { isOpen: false, statusText: `After hours · ${hhmm} IST` };
}

function buildLiveWhatsAppLink(res: SubmittedContactResult): string {
  const lines = [
    `Hello BatchFlow team (${res.ticketId}),`,
    '',
    `Topic: ${res.topic}`,
    `Name: ${res.name}`,
    `Mobile: +91 ${res.phone}`,
    `Email: ${res.email}`,
    ...(res.instituteName ? [`Class: ${res.instituteName}`] : []),
    '',
    res.message,
  ].join('\n');
  return `https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(lines)}`;
}

function buildGmailComposeLink(res: SubmittedContactResult): string {
  const subject = `[BatchFlow ${res.ticketId}] ${res.topic} — ${res.instituteName || res.name}`;
  const body = [
    `Reference: ${res.ticketId}`,
    `Name: ${res.name}`,
    `Mobile: +91 ${res.phone}`,
    `Email: ${res.email}`,
    ...(res.instituteName ? [`Coaching class: ${res.instituteName}`] : []),
    `Topic: ${res.topic}`,
    '',
    res.message,
  ].join('\n');
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(res.recipientEmail)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildMailtoLink(res: SubmittedContactResult): string {
  const subject = `[BatchFlow ${res.ticketId}] ${res.topic}`;
  const body = [
    `Name: ${res.name}`,
    `Mobile: +91 ${res.phone}`,
    `Email: ${res.email}`,
    ...(res.instituteName ? [`Class: ${res.instituteName}`] : []),
    '',
    res.message,
  ].join('\n');
  return `mailto:${res.recipientEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function ContactPage() {
  const router = useRouter();
  const { ready, currentUser, logout } = useClassora();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const prefersReducedMotion = useReducedMotion();

  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  // Form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [instituteName, setInstituteName] = useState('');
  const [message, setMessage] = useState('');
  const [selectedTopicId, setSelectedTopicId] = useState<(typeof TOPIC_OPTIONS)[number]['id']>('launch');
  const [formErrors, setFormErrors] = useState<{
    name?: string;
    phone?: string;
    email?: string;
    message?: string;
  }>({});

  // UI & transport state
  const [submitting, setSubmitting] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [submittedResult, setSubmittedResult] = useState<SubmittedContactResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<'email' | 'ticket' | null>(null);
  const [passFlipped, setPassFlipped] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [istTimeHHMM, setIstTimeHHMM] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

  const navItems = useMemo(
    () => [
      { label: 'Overview', href: '/' },
      { label: 'Portals', href: '/#features' },
      { label: 'Pricing', href: '/#pricing' },
      { label: 'Contact', href: '/contact' },
    ],
    []
  );

  const mobileNavEntries: MobileNavEntry[] = useMemo(
    () => [
      {
        id: 'overview',
        label: 'Back to Home',
        caption: 'Open digital register & overview',
        href: '/',
      },
      {
        id: 'features',
        label: 'Portals & Roles',
        caption: 'Tutor, Parent & Student workspace features',
        href: '/#features',
      },
      {
        id: 'pricing',
        label: 'Plans & Pricing',
        caption: '₹0 Free, Pro & Coaching Institute tiers',
        href: '/#pricing',
      },
      {
        id: 'contact',
        label: 'Contact Support',
        caption: 'Direct onboarding & priority helpdesk',
        active: true,
        onSelect: () => setMobileMenuOpen(false),
      },
    ],
    []
  );

  useEffect(() => {
    let active = true;
    fetch('/api/contact')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { emailConfigured?: boolean } | null) => {
        if (active && data && typeof data.emailConfigured === 'boolean') {
          setEmailConfigured(data.emailConfigured);
        }
      })
      .catch(() => {
        if (active) setEmailConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncClock = () => setIstTimeHHMM(getLocalTimeHHMM(new Date(), WORKSPACE_TIMEZONE));
    syncClock();
    const timer = window.setInterval(syncClock, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.contact-ruby [data-reveal]'));
    if (reduced) {
      nodes.forEach((n) => n.classList.add('is-visible'));
      return undefined;
    }

    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );
    nodes.forEach((n) => obs.observe(n));
    return () => obs.disconnect();
  }, []);

  const activeTopic = useMemo(
    () => TOPIC_OPTIONS.find((t) => t.id === selectedTopicId) ?? TOPIC_OPTIONS[0],
    [selectedTopicId]
  );

  const deskState = useMemo(() => computeIstDeskState(istTimeHHMM), [istTimeHHMM]);

  const quickWhatsAppDirect = useMemo(() => {
    const quickText = [
      'Hello BatchFlow team,',
      `Topic: ${activeTopic.topicValue}`,
      ...(instituteName.trim() ? [`Class: ${instituteName.trim()}`] : []),
    ].join('\n');
    return `https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(quickText)}`;
  }, [activeTopic.topicValue, instituteName]);

  const copyValue = async (text: string, key: 'email' | 'ticket', label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      toast.error('Copy failed. Please copy manually.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = sanitizePhoneInput(phone);
    const cleanEmail = email.trim();
    const cleanInstitute = instituteName.trim();
    const cleanMessage = message.trim();

    const nextErrors: typeof formErrors = {};
    if (!cleanName) {
      nextErrors.name = 'Enter your full name.';
    }
    const phoneErr = getMobilePhoneError(cleanPhone, { required: true });
    if (phoneErr) {
      nextErrors.phone = phoneErr;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (cleanMessage.length < 8) {
      nextErrors.message = 'Add at least 8 characters describing your message.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      const firstErr = Object.values(nextErrors)[0];
      if (firstErr) toast.error(firstErr);
      return;
    }

    setFormErrors({});
    setSubmitting(true);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          topic: activeTopic.topicValue,
          instituteName: cleanInstitute || undefined,
          message: cleanMessage,
          honeypot,
          botToken,
        }),
      });
      const data = await response.json();

      if (!response.ok || !data?.ok) {
        toast.error(data?.error || 'Could not send your message.');
        setSubmitting(false);
        return;
      }

      const result: SubmittedContactResult = {
        ticketId: data.ticketId || `BF-${Date.now().toString(36).toUpperCase()}`,
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        topic: activeTopic.topicValue,
        instituteName: cleanInstitute,
        message: cleanMessage,
        emailDelivered: Boolean(data.emailDelivered),
        savedToDb: Boolean(data.savedToDb),
        recipientEmail: data.recipientEmail || SUPPORT_EMAIL,
      };
      setSubmittedResult(result);
      toast.success(
        result.emailDelivered
          ? `Ticket ${result.ticketId} sent to founder inbox`
          : `Ticket ${result.ticketId} saved to Admin Inbox`
      );
    } catch {
      toast.error('Network issue while sending message. Please try WhatsApp directly.');
    } finally {
      setSubmitting(false);
    }
  };

  const [currentYear, setCurrentYear] = useState(2026);

  useEffect(() => {
    setCurrentYear(new Date().getFullYear());
  }, []);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4] transition-[background-color,color] duration-300">
      <CurtainReveal
        curtainColor={isDark ? '#330511' : '#4E091B'}
        highlightColor={isDark ? '#5A0B20' : '#7C122D'}
        shadowColor={isDark ? '#0C0104' : '#140207'}
        delay={0.3}
        duration={2.0}
        ease="theatre"
      />
      <StudioCursor isDark={isDark} accent="ruby" />

      {/* Matching Ambient Ruby Editorial Backdrop (No 3D Book) */}
      <AscendAtmosphereCanvas isDark={isDark} />

      <div className="relative z-10 flex min-h-screen flex-col contact-ruby-horizon">
        {/* ================================================================
            FIXED TOP RUBY NAVBAR MATCHING HOMEPAGE (ZERO TOP GAP)
           ================================================================ */}
        <header className="fixed top-0 left-0 right-0 z-50 border-b border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/95 dark:bg-[#0E0307]/95 backdrop-blur-xl shadow-xs">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-1.5 sm:gap-4 px-3 sm:px-6 py-2.5">
            <Link
              href="/"
              aria-label="BatchFlow Home"
              data-cursor="cta"
              className="contact-focusable rounded-xl shrink-0 min-w-0 inline-flex items-center min-h-[40px]"
            >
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
                activeIndex={3}
                onChange={(_idx, item) => {
                  if (item.href && item.href !== '/contact') {
                    router.push(item.href);
                  }
                }}
                theme={isDark ? 'dark' : 'light'}
                frame={false}
                size="sm"
                color={isDark ? '#E11D48' : '#BE123C'}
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
              <ThemeToggle variant="ruby" className="contact-hit-ext" />

              {isAuthenticatedUser ? (
                <>
                  <span className="hidden md:inline-flex items-center text-[11px] font-medium text-[#BE123C] dark:text-rose-300 capitalize px-1.5">
                    {currentUser?.role?.replace('_', ' ')}
                  </span>
                  <Link
                    href={dashboardHref}
                    data-cursor="flame"
                    className="contact-focusable contact-press hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] pl-4 pr-3.5 py-2 text-sm font-semibold text-white shadow-sm whitespace-nowrap"
                  >
                    <span>My Dashboard</span>
                    <ArrowRight size={14} weight="bold" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    data-cursor="cta"
                    onClick={async () => {
                      await logout();
                    }}
                    title="Sign Out"
                    className="contact-focusable contact-press hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] px-3.5 py-2 text-xs font-semibold text-[#BE123C] dark:text-rose-300 hover:bg-white dark:hover:bg-rose-950/80 cursor-pointer"
                  >
                    <SignOut size={14} weight="bold" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    data-cursor="cta"
                    className="contact-focusable contact-press hidden sm:inline-flex min-h-[40px] items-center rounded-[10px] border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] px-4 py-2 text-xs sm:text-sm font-medium text-[#1B0D11] dark:text-rose-50 hover:bg-white dark:hover:bg-[#350D1A] whitespace-nowrap"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/register"
                    data-cursor="flame"
                    className="contact-focusable contact-press hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] pl-4 pr-3.5 py-2 text-sm font-semibold text-white shadow-sm whitespace-nowrap"
                  >
                    <span>Start Free</span>
                    <ArrowRight size={14} weight="bold" aria-hidden="true" />
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="contact-focusable contact-press lg:hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] text-[#1B0D11] dark:text-rose-50 cursor-pointer"
              >
                {mobileMenuOpen ? <X size={18} weight="bold" aria-hidden="true" /> : <List size={18} weight="bold" aria-hidden="true" />}
              </button>
            </div>
          </div>
        </header>

        <div className="h-[61px] shrink-0" aria-hidden="true" />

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
            ARCHITECTURAL SPLIT CONTACT WORKSPACE (LIQUID GLASS, NO BOOK)
           ================================================================ */}
        <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 pt-8 sm:pt-12 pb-12 sm:pb-16">
          <div className="grid gap-8 lg:gap-12 lg:grid-cols-12 items-start">
            {/* LEFT 5 COLS: Direct Headline, Contact Pass & Portal Shortcuts */}
            <div className="lg:col-span-5 min-w-0 space-y-6">
              <div className="space-y-3.5">
                <p
                  data-reveal=""
                  style={{ '--rd': '40ms' } as CSSProperties}
                  className="inline-flex items-center gap-2 text-xs font-medium tabular-nums text-[#5E454C] dark:text-rose-200/85"
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      deskState.isOpen ? 'bg-[#10B981] motion-safe:animate-pulse' : 'bg-[#FB7185]'
                    }`}
                  />
                  <Globe size={14} weight="duotone" aria-hidden="true" className="text-[#BE123C] dark:text-[#FDA4AF]" />
                  <span>{deskState.statusText}</span>
                </p>

                <h1
                  data-reveal=""
                  style={{ '--rd': '100ms' } as CSSProperties}
                  className="text-4xl sm:text-5xl font-bold tracking-[-0.035em] leading-[1.01] text-balance text-[#1B0D11] dark:text-white"
                >
                  Talk directly to our{' '}
                  <em className="font-ruby-italic font-normal text-[#BE123C] dark:text-[#FDA4AF]">
                    team.
                  </em>
                </h1>

                <p
                  data-reveal=""
                  style={{ '--rd': '160ms' } as CSSProperties}
                  className="text-sm sm:text-base text-[#4B3239] dark:text-rose-100/80 leading-relaxed max-w-sm text-pretty"
                >
                  Class onboarding, batch migration, or parent portal support — real human responses on WhatsApp and email the same day.
                </p>
              </div>

              {/* Interactive 3D Liquid-Glass Ruby Contact Pass (no nested interactive controls) */}
              <div
                data-reveal=""
                style={{ '--rd': '220ms' } as CSSProperties}
                data-cursor="card"
                data-cursor-label="3D PASS"
              >
                <TiltedCard
                  containerWidth="100%"
                  containerHeight={228}
                  imageWidth="100%"
                  imageHeight={228}
                  radius={24}
                  rotateAmplitude={8}
                  scaleOnHover={1.015}
                  glare={0.4}
                  glareColor="#FB7185"
                  gyroscope
                  flipOnClick={false}
                  flipped={passFlipped}
                  onFlip={setPassFlipped}
                  altText="BatchFlow Direct Contact Pass"
                  backContent={
                    <div
                      inert={!passFlipped}
                      aria-hidden={!passFlipped}
                      className="h-full w-full p-5 sm:p-6 flex flex-col justify-between text-[#FDF2F4]"
                      style={{
                        background:
                          'linear-gradient(150deg, rgba(38, 8, 19, 0.96) 0%, rgba(14, 3, 7, 0.98) 100%)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FDA4AF]">
                          BatchFlow Direct
                        </span>
                        <button
                          type="button"
                          onClick={() => setPassFlipped(false)}
                          className="contact-focusable contact-press inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-rose-200/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          Flip back ↻
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5 text-left tabular-nums">
                        <div className="rounded-xl border border-rose-200/15 bg-black/25 p-2.5">
                          <span className="block text-[10px] font-medium text-rose-200/75 uppercase">
                            Hours
                          </span>
                          <span className="block text-sm font-semibold text-white mt-0.5">
                            9 AM – 9 PM
                          </span>
                          <span className="block text-[10px] font-medium text-[#FB7185]">IST</span>
                        </div>
                        <div className="rounded-xl border border-rose-200/15 bg-black/25 p-2.5">
                          <span className="block text-[10px] font-medium text-rose-200/75 uppercase">
                            UPI Cut
                          </span>
                          <span className="block text-sm font-semibold text-white mt-0.5">
                            <OdometerNumber value={0} prefix="₹" startOnView={false} />
                          </span>
                          <span className="block text-[10px] font-medium text-[#34D399]">
                            0% Fee
                          </span>
                        </div>
                        <div className="rounded-xl border border-rose-200/15 bg-black/25 p-2.5">
                          <span className="block text-[10px] font-medium text-rose-200/75 uppercase">
                            Setup
                          </span>
                          <span className="block text-sm font-semibold text-white mt-0.5">
                            Same Day
                          </span>
                          <span className="block text-[10px] font-medium text-[#FB7185]">Live</span>
                        </div>
                      </div>

                      <p className="text-xs text-rose-200/80 truncate">
                        Every ticket reaches {SUPPORT_EMAIL} &amp; Admin Inbox.
                      </p>
                    </div>
                  }
                >
                  <div
                    inert={passFlipped}
                    aria-hidden={passFlipped}
                    className="h-full w-full p-5 sm:p-6 flex flex-col justify-between text-[#FDF2F4]"
                    style={{
                      background:
                        'radial-gradient(110% 100% at 95% 5%, rgba(225, 29, 72, 0.34) 0%, rgba(38, 8, 19, 0.94) 50%, #0E0307 100%)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FDA4AF]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" aria-hidden="true" />
                          <span>Direct Support Line</span>
                        </span>
                        <a
                          href={`tel:+${SUPPORT_WHATSAPP_DIGITS}`}
                          className="contact-focusable mt-1 inline-flex min-h-[40px] items-center rounded-lg font-ruby-display text-xl sm:text-2xl font-bold tracking-[-0.02em] tabular-nums hover:underline"
                        >
                          {SUPPORT_PHONE_DISPLAY}
                        </a>
                      </div>
                      <span className="text-sm text-rose-200/45" aria-hidden="true">*</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-rose-100/95">
                      <a
                        href={`mailto:${SUPPORT_EMAIL}`}
                        className="contact-focusable min-w-0 min-h-[40px] inline-flex items-center rounded-md font-medium hover:underline"
                      >
                        <span className="block truncate">{SUPPORT_EMAIL}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => copyValue(SUPPORT_EMAIL, 'email', 'Email address')}
                        aria-label={copiedKey === 'email' ? 'Email copied' : 'Copy email address'}
                        className="contact-focusable contact-press inline-grid place-items-center min-h-[40px] rounded-lg border border-rose-200/20 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white shrink-0 cursor-pointer"
                      >
                        <span className={`[grid-area:1/1] ${copiedKey === 'email' ? 'invisible' : ''}`}>
                          Copy
                        </span>
                        <span
                          aria-hidden={copiedKey !== 'email'}
                          className={`[grid-area:1/1] inline-flex items-center gap-1 ${copiedKey === 'email' ? '' : 'invisible'}`}
                        >
                          <Check size={12} weight="bold" aria-hidden="true" />
                          Copied
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-rose-200/12">
                      <a
                        href={quickWhatsAppDirect}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-cursor="wa"
                        className="contact-focusable contact-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] px-3.5 py-2 text-xs font-semibold text-white"
                      >
                        <WhatsappLogo size={15} weight="fill" aria-hidden="true" />
                        <span>WhatsApp Chat</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setPassFlipped(true)}
                        className="contact-focusable contact-press inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-rose-200/20 bg-white/[0.08] hover:bg-white/[0.16] px-3 py-1.5 text-xs font-semibold text-rose-100 cursor-pointer"
                      >
                        <span>Hours &amp; SLA ↻</span>
                      </button>
                    </div>
                  </div>
                </TiltedCard>
              </div>

              {/* Minimal Direct Portal Links */}
              <div
                data-reveal=""
                style={{ '--rd': '280ms' } as CSSProperties}
                className="flex flex-wrap items-center gap-2 pt-1"
              >
                <Link
                  href="/register"
                  data-cursor="cta"
                  className="contact-focusable contact-press inline-flex min-h-[44px] sm:min-h-[40px] items-center rounded-[10px] border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-2 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] backdrop-blur-sm"
                >
                  Tutor Sign Up →
                </Link>
                <Link
                  href="/login?portal=parent"
                  data-cursor="cta"
                  className="contact-focusable contact-press inline-flex min-h-[44px] sm:min-h-[40px] items-center rounded-[10px] border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-2 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] backdrop-blur-sm"
                >
                  Parent Login →
                </Link>
                <Link
                  href="/student-login"
                  data-cursor="cta"
                  className="contact-focusable contact-press inline-flex min-h-[44px] sm:min-h-[40px] items-center rounded-[10px] border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-2 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] backdrop-blur-sm"
                >
                  Student PIN →
                </Link>
                <Link
                  href="/login"
                  data-cursor="cta"
                  className="contact-focusable contact-press inline-flex min-h-[44px] sm:min-h-[40px] items-center rounded-[10px] border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-2 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] backdrop-blur-sm"
                >
                  Portal Login →
                </Link>
              </div>
            </div>

            {/* RIGHT 7 COLS: Clean Ruby Liquid-Glass Message Composer */}
            <div
              data-reveal=""
              style={{ '--rd': '140ms' } as CSSProperties}
              className="lg:col-span-7 min-w-0"
            >
              <div className="ruby-liquid-glass rounded-[28px] p-5 sm:p-8" data-cursor="card">
                <AnimatePresence mode="wait">
                  {submittedResult ? (
                    <motion.div
                      key="receipt-view"
                      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                      transition={{ duration: 0.35, ease: EASE_ASC }}
                      className="relative z-10 space-y-6"
                    >
                      <div className="flex items-start justify-between gap-4 border-b border-rose-950/10 dark:border-rose-200/10 pb-5">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-[#047857] dark:text-[#34D399]">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                              Ticket Confirmed · {submittedResult.ticketId}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyValue(submittedResult.ticketId, 'ticket', 'Ticket ID')}
                              aria-label={copiedKey === 'ticket' ? 'Ticket ID copied' : 'Copy Ticket ID'}
                              className="contact-focusable contact-press inline-grid place-items-center min-h-[40px] px-3 py-1.5 rounded-lg border border-rose-950/15 dark:border-rose-200/15 text-xs font-medium text-[#5E454C] dark:text-rose-200/80 cursor-pointer"
                            >
                              <span className={`[grid-area:1/1] inline-flex items-center gap-1 ${copiedKey === 'ticket' ? 'invisible' : ''}`}>
                                <Copy size={12} aria-hidden="true" />
                                <span>Copy</span>
                              </span>
                              <span
                                aria-hidden={copiedKey !== 'ticket'}
                                className={`[grid-area:1/1] inline-flex items-center gap-1 ${copiedKey === 'ticket' ? '' : 'invisible'}`}
                              >
                                <Check size={12} aria-hidden="true" />
                                <span>Copied</span>
                              </span>
                            </button>
                          </div>
                          <h2 className="mt-3 text-2xl font-bold tracking-[-0.025em] text-[#1B0D11] dark:text-white text-balance">
                            {submittedResult.emailDelivered
                              ? `Message delivered for ${submittedResult.name}`
                              : `Saved under ${submittedResult.topic}`}
                          </h2>
                        </div>
                        <CheckCircle
                          size={30}
                          weight="fill"
                          aria-hidden="true"
                          className="text-[#059669] dark:text-[#34D399] shrink-0"
                        />
                      </div>

                      <p className="text-sm leading-relaxed text-[#5E454C] dark:text-rose-100/80 max-w-[54ch] text-pretty">
                        {submittedResult.emailDelivered
                          ? `Sent to ${submittedResult.recipientEmail}. Replies reach you at ${submittedResult.email} or +91 ${submittedResult.phone}.`
                          : `Ticket ${submittedResult.ticketId} is saved in Admin Inbox. You can also forward it directly below.`}
                      </p>

                      <div className="grid sm:grid-cols-3 gap-3">
                        <a
                          href={buildLiveWhatsAppLink(submittedResult)}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-cursor="wa"
                          className="contact-focusable contact-press min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#15803D] hover:bg-[#166534] px-4 py-2.5 text-sm font-semibold text-white"
                        >
                          <WhatsappLogo size={17} weight="fill" aria-hidden="true" />
                          <span>WhatsApp</span>
                        </a>
                        <a
                          href={buildGmailComposeLink(submittedResult)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="contact-focusable contact-press min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#1B0D11] dark:text-white hover:bg-white dark:hover:bg-white/10"
                        >
                          <EnvelopeSimple size={17} aria-hidden="true" />
                          <span>Gmail Web</span>
                        </a>
                        <a
                          href={buildMailtoLink(submittedResult)}
                          className="contact-focusable contact-press min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#1B0D11] dark:text-white hover:bg-white dark:hover:bg-white/10"
                        >
                          <PaperPlaneTilt size={17} aria-hidden="true" />
                          <span>Mail app</span>
                        </a>
                      </div>

                      <div className="border-t border-rose-950/10 dark:border-rose-200/10 pt-5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setSubmittedResult(null);
                            setMessage('');
                          }}
                          className="contact-focusable contact-press min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-5 py-2 text-xs font-semibold text-[#1B0D11] dark:text-white cursor-pointer"
                        >
                          Send another message
                        </button>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.form
                      key="composer-form"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.22, ease: EASE_ASC }}
                      onSubmit={handleSubmit}
                      noValidate
                      className="relative z-10 space-y-4"
                    >
                      <BotProtectionFields
                        honeypot={honeypot}
                        onHoneypotChange={setHoneypot}
                        onBotTokenReady={setBotToken}
                      />

                      {/* Form Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-950/10 dark:border-rose-200/10 pb-3.5">
                        <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.025em] text-[#1B0D11] dark:text-white">
                          Send a <em className="font-ruby-italic font-normal text-[#BE123C] dark:text-[#FDA4AF]">message</em>
                        </h2>
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047857] dark:text-[#34D399]">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                          {emailConfigured === false ? 'Admin inbox ready' : 'Email & WhatsApp ready'}
                        </span>
                      </div>

                      {/* Topic Selector Controls */}
                      <div className="flex flex-wrap gap-2" role="group" aria-label="Contact topic">
                        {TOPIC_OPTIONS.map((topic) => {
                          const active = topic.id === selectedTopicId;
                          return (
                            <button
                              key={topic.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setSelectedTopicId(topic.id)}
                              className={`contact-focusable contact-press min-h-[44px] sm:min-h-[40px] rounded-[10px] px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                                active
                                  ? 'bg-[#BE123C] text-white shadow-xs'
                                  : 'border border-rose-950/12 dark:border-rose-200/15 bg-white/75 dark:bg-white/[0.04] text-[#5E454C] dark:text-rose-200/80 hover:border-[#BE123C]/50 hover:text-[#1B0D11] dark:hover:text-white'
                              }`}
                            >
                              {topic.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Row 1: Name & Mobile */}
                      <div className="grid gap-3.5 sm:grid-cols-2 min-w-0">
                        <div className="min-w-0 space-y-1.5">
                          <label
                            htmlFor="contact-name"
                            className="block text-xs font-semibold text-[#4B3239] dark:text-rose-100/85"
                          >
                            Full name *
                          </label>
                          <input
                            id="contact-name"
                            type="text"
                            required
                            value={name}
                            onChange={(e) => {
                              setName(e.target.value);
                              if (formErrors.name) setFormErrors((p) => ({ ...p, name: undefined }));
                            }}
                            placeholder="Faisal Zariwala"
                            aria-invalid={Boolean(formErrors.name)}
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm text-[#1B0D11] dark:text-white placeholder:text-[#755A62] dark:placeholder:text-rose-200/45 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition-[border-color,box-shadow,background-color] duration-150 ease-out"
                          />
                          {formErrors.name && (
                            <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                              {formErrors.name}
                            </p>
                          )}
                        </div>

                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="contact-phone"
                              className="block text-xs font-semibold text-[#4B3239] dark:text-rose-100/85"
                            >
                              WhatsApp / Mobile *
                            </label>
                            <span
                              className={`min-w-[5ch] text-right text-xs font-semibold tabular-nums ${
                                phone.length === 10
                                  ? 'text-[#047857] dark:text-[#34D399]'
                                  : phone.length > 0
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-[#755A62] dark:text-rose-200/50'
                              }`}
                            >
                              {phone.length}/10
                            </span>
                          </div>
                          <input
                            id="contact-phone"
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            required
                            value={phone}
                            onChange={(e) => {
                              const cleaned = sanitizePhoneInput(e.target.value);
                              setPhone(cleaned);
                              if (formErrors.phone && !getMobilePhoneError(cleaned, { required: true })) {
                                setFormErrors((p) => ({ ...p, phone: undefined }));
                              }
                            }}
                            placeholder="10-digit Indian mobile"
                            aria-invalid={Boolean(formErrors.phone)}
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm tabular-nums text-[#1B0D11] dark:text-white placeholder:text-[#755A62] dark:placeholder:text-rose-200/45 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition-[border-color,box-shadow,background-color] duration-150 ease-out"
                          />
                          {formErrors.phone && (
                            <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                              {formErrors.phone}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Email & Class Name */}
                      <div className="grid gap-3.5 sm:grid-cols-2 min-w-0">
                        <div className="min-w-0 space-y-1.5">
                          <label
                            htmlFor="contact-email"
                            className="block text-xs font-semibold text-[#4B3239] dark:text-rose-100/85"
                          >
                            Email address *
                          </label>
                          <input
                            id="contact-email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (formErrors.email) setFormErrors((p) => ({ ...p, email: undefined }));
                            }}
                            placeholder="you@example.com"
                            aria-invalid={Boolean(formErrors.email)}
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm text-[#1B0D11] dark:text-white placeholder:text-[#755A62] dark:placeholder:text-rose-200/45 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition-[border-color,box-shadow,background-color] duration-150 ease-out"
                          />
                          {formErrors.email && (
                            <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                              {formErrors.email}
                            </p>
                          )}
                        </div>

                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="contact-institute"
                              className="block text-xs font-semibold text-[#4B3239] dark:text-rose-100/85"
                            >
                              Class name
                            </label>
                            <span className="text-xs text-[#755A62] dark:text-rose-200/55">
                              Optional
                            </span>
                          </div>
                          <input
                            id="contact-institute"
                            type="text"
                            value={instituteName}
                            onChange={(e) => setInstituteName(e.target.value)}
                            placeholder="Apex Coaching Classes"
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm text-[#1B0D11] dark:text-white placeholder:text-[#755A62] dark:placeholder:text-rose-200/45 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition-[border-color,box-shadow,background-color] duration-150 ease-out"
                          />
                        </div>
                      </div>

                      {/* Message */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-message"
                          className="block text-xs font-semibold text-[#4B3239] dark:text-rose-100/85"
                        >
                          Message *
                        </label>
                        <textarea
                          id="contact-message"
                          rows={3}
                          required
                          value={message}
                          onChange={(e) => {
                            setMessage(e.target.value);
                            if (formErrors.message && e.target.value.trim().length >= 8) {
                              setFormErrors((p) => ({ ...p, message: undefined }));
                            }
                          }}
                          placeholder={activeTopic.placeholder}
                          aria-invalid={Boolean(formErrors.message)}
                          className="w-full rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 p-3.5 text-sm leading-relaxed text-[#1B0D11] dark:text-white placeholder:text-[#755A62] dark:placeholder:text-rose-200/45 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition-[border-color,box-shadow,background-color] duration-150 ease-out"
                        />
                        {formErrors.message && (
                          <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                            {formErrors.message}
                          </p>
                        )}
                      </div>

                      {/* Submit Action (zero width shift on pending state) */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-rose-950/10 dark:border-rose-200/10 pt-4">
                        <span className="inline-flex items-center gap-2 text-xs text-[#5E454C] dark:text-rose-200/75">
                          <ShieldCheck
                            size={16}
                            weight="fill"
                            aria-hidden="true"
                            className="text-[#059669] dark:text-[#34D399] shrink-0"
                          />
                          <span>Goes straight to founder inbox</span>
                        </span>

                        <Magnet
                          wrapperClassName="w-full sm:w-auto max-w-full"
                          style={{ display: 'block' }}
                          padding={36}
                          magnetStrength={5}
                          maxOffset={5}
                          tilt={2}
                          scale={1.015}
                        >
                          <ClickSpark
                            className="!h-auto w-full sm:w-auto inline-flex"
                            sparkColor={['#BE123C', '#E11D48', '#FDA4AF']}
                            shape="star"
                            sparkCount={9}
                            sparkSize={10}
                            sparkRadius={22}
                            ring
                            glow={0.55}
                          >
                            <button
                              type="submit"
                              disabled={submitting}
                              data-cursor="flame"
                              data-cursor-label="SEND"
                              className="contact-focusable ruby-pill-cta w-full sm:w-auto justify-between sm:justify-center disabled:opacity-60 cursor-pointer"
                            >
                              <span className="inline-grid place-items-center">
                                <span className={`[grid-area:1/1] ${submitting ? 'invisible' : ''}`}>
                                  Send message
                                </span>
                                <span
                                  aria-hidden={!submitting}
                                  className={`[grid-area:1/1] ${submitting ? '' : 'invisible'}`}
                                >
                                  Sending…
                                </span>
                              </span>
                              <span className="ruby-pill-cta__dot" aria-hidden="true">
                                <ArrowRight size={15} weight="bold" />
                              </span>
                            </button>
                          </ClickSpark>
                        </Magnet>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </main>

        {/* ================================================================
            GROUNDED 3-COLUMN ARCHITECTURAL FOOTER MATCHING HOMEPAGE
           ================================================================ */}
        <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 pb-8">
          <footer className="rounded-3xl border border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/95 dark:bg-[#0E0307]/95 backdrop-blur-xl p-6 sm:p-9 shadow-sm">
            <div className="flex flex-col md:flex-row items-start justify-between gap-8">
              <div className="space-y-2.5 max-w-xs">
                <ClassoraLogo size="sm" variant="ruby" subtitle="Tuition & Coaching OS" />
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
                  The calmer digital register connecting Indian tutors, parents, and students with strict RLS data isolation.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-6 sm:gap-12 text-xs">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B4B53] dark:text-rose-200/70">
                    Portals
                  </p>
                  <div className="flex flex-col gap-0.5 text-[#3F101E] dark:text-rose-100/85">
                    <Link href="/register" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Tutor Sign Up
                    </Link>
                    <Link href="/login?portal=parent" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Parent Portal Login
                    </Link>
                    <Link href="/student-login" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Student PIN Login
                    </Link>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B4B53] dark:text-rose-200/70">
                    Platform
                  </p>
                  <div className="flex flex-col gap-0.5 text-[#3F101E] dark:text-rose-100/85">
                    <Link href="/#features" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Capabilities
                    </Link>
                    <Link href="/#showcase" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Live Portals
                    </Link>
                    <Link href="/#pricing" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Plans &amp; Fees
                    </Link>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B4B53] dark:text-rose-200/70">
                    Legal &amp; Access
                  </p>
                  <div className="flex flex-col gap-0.5 text-[#3F101E] dark:text-rose-100/85">
                    <Link href="/login" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Account Login
                    </Link>
                    <Link href="/privacy" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Privacy Policy
                    </Link>
                    <Link href="/terms" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Terms of Use
                    </Link>
                    <Link href="/refund-policy" className="contact-focusable inline-flex min-h-[40px] sm:min-h-[34px] items-center rounded-md hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Refund Policy
                    </Link>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-rose-950/10 dark:border-rose-200/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B4B53] dark:text-rose-200/70">
              <span>© {currentYear} BatchFlow · Coaching Management OS.</span>
              <span className="inline-flex items-center gap-1 text-amber-800 dark:text-amber-400 font-medium">
                <Star size={14} weight="fill" aria-hidden="true" /> Zero Gateway Commission
              </span>
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}
