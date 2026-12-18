'use client';

import React, { useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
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
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { ClickSpark, GooeyNav, Magnet } from '@/components/reactbits';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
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

  useEffect(() => {
    if (!mobileMenuOpen && !legalModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setLegalModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen, legalModal]);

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

  const currentYear = new Date().getFullYear();

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4] transition-[background-color,color] duration-300">
      <StudioCursor isDark={isDark} accent="ruby" />

      {/* Matching Ambient Ruby Editorial Backdrop (No 3D Book) */}
      <AscendAtmosphereCanvas isDark={isDark} />

      <div className="relative z-10 flex min-h-screen flex-col justify-between contact-ruby-horizon">
        {/* ================================================================
            STICKY RUBY NAVBAR MATCHING HOMEPAGE GOOEYNAV & THEME TOGGLE
           ================================================================ */}
        <header className="sticky top-0 z-50 border-b border-rose-950/15 dark:border-rose-200/15 bg-[#EBE3E2]/95 dark:bg-[#0E0307]/95 backdrop-blur-xl shadow-xs">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-1.5 sm:gap-4 px-3 sm:px-6 py-2.5">
            <Link
              href="/"
              aria-label="BatchFlow Home"
              data-cursor="cta"
              className="shrink-0 min-w-0"
            >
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

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <ThemeToggle className="origin-right scale-[0.88] sm:scale-100" />

              {isAuthenticatedUser ? (
                <>
                  <span className="hidden md:inline-flex items-center rounded-full border border-[#FBCFE8] dark:border-rose-800 bg-white/80 dark:bg-rose-950/60 px-3 py-1 text-[11px] font-semibold text-[#BE123C] dark:text-rose-300 capitalize">
                    {currentUser?.role?.replace('_', ' ')}
                  </span>
                  <Link
                    href={dashboardHref}
                    data-cursor="flame"
                    className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
                  >
                    <span className="hidden sm:inline">My Dashboard</span>
                    <span className="sm:hidden">Portal</span>
                    <ArrowRight size={14} weight="bold" />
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
                    <SignOut size={14} weight="bold" />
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
                    className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-sm font-semibold text-white shadow-sm transition-all whitespace-nowrap"
                  >
                    <span>Start Free</span>
                    <ArrowRight size={14} weight="bold" />
                  </Link>
                </>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="lg:hidden inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/90 dark:bg-[#260912] text-[#1B0D11] dark:text-rose-50 cursor-pointer"
              >
                {mobileMenuOpen ? <X size={16} weight="bold" /> : <List size={16} weight="bold" />}
              </button>
            </div>
          </div>

          {/* Floating Opaque Mobile Drawer Matching Homepage */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: EASE_ASC }}
                className="lg:hidden absolute left-0 right-0 top-full z-50 border-t border-b border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] shadow-2xl"
              >
                <div className="mx-auto max-w-7xl px-4 py-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href="/"
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex items-center justify-between rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-4 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100"
                    >
                      <span>Back to Home</span>
                      <ArrowLeft size={13} weight="bold" />
                    </Link>
                    <Link
                      href="/#pricing"
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex items-center justify-between rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-4 py-2.5 text-xs font-semibold text-[#1B0D11] dark:text-rose-100"
                    >
                      <span>Plans &amp; Fees</span>
                      <ArrowRight size={13} weight="bold" />
                    </Link>
                  </div>

                  <div className="pt-2 border-t border-rose-950/10 dark:border-rose-200/10">
                    {isAuthenticatedUser ? (
                      <div className="flex items-center gap-2">
                        <Link
                          href={dashboardHref}
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex-1 inline-flex items-center justify-center rounded-full bg-[#BE123C] px-4 py-2.5 text-xs font-semibold text-white"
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
                          <SignOut size={14} weight="bold" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    ) : (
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
                          Student PIN
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {/* ================================================================
            ARCHITECTURAL SPLIT CONTACT WORKSPACE (LIQUID GLASS, NO BOOK)
           ================================================================ */}
        <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-10 sm:pt-14 pb-12 sm:pb-16">
          <div className="grid gap-8 lg:gap-12 lg:grid-cols-12 items-start">
            {/* LEFT 5 COLS: Direct Headline, Contact Pass & Portal Shortcuts */}
            <div className="lg:col-span-5 min-w-0 space-y-6">
              <div className="space-y-3.5">
                <div
                  data-reveal=""
                  style={{ '--rd': '40ms' } as CSSProperties}
                  className="inline-flex items-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white/85 dark:bg-[#260912]/85 px-3.5 py-1 text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#5E454C] dark:text-rose-200/85 backdrop-blur-md shadow-xs"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      deskState.isOpen ? 'bg-[#10B981] animate-pulse' : 'bg-[#FB7185]'
                    }`}
                  />
                  <Globe size={13} weight="duotone" className="text-[#BE123C] dark:text-[#FDA4AF]" />
                  <span>{deskState.statusText}</span>
                </div>

                <h1
                  data-reveal=""
                  style={{ '--rd': '100ms' } as CSSProperties}
                  className="text-4xl sm:text-5xl font-bold tracking-[-0.035em] leading-[1.01] text-[#1B0D11] dark:text-white"
                >
                  Talk directly to our{' '}
                  <em className="font-ruby-italic font-normal bg-gradient-to-b from-[#BE123C] to-[#FB7185] dark:from-[#FDA4AF] dark:to-[#E11D48] bg-clip-text text-transparent">
                    team.
                  </em>
                </h1>

                <p
                  data-reveal=""
                  style={{ '--rd': '160ms' } as CSSProperties}
                  className="text-sm sm:text-base text-[#4B3239] dark:text-rose-100/80 leading-relaxed max-w-sm"
                >
                  Class onboarding, batch migration, or parent portal support — real human responses on WhatsApp and email the same day.
                </p>
              </div>

              {/* Interactive 3D Liquid-Glass Ruby Contact Pass */}
              <div
                data-reveal=""
                style={{ '--rd': '220ms' } as CSSProperties}
                data-cursor="card"
                data-cursor-label="FLIP PASS"
              >
                <TiltedCard
                  containerWidth="100%"
                  containerHeight={216}
                  imageWidth="100%"
                  imageHeight={216}
                  radius={24}
                  rotateAmplitude={8}
                  scaleOnHover={1.015}
                  glare={0.4}
                  glareColor="#FB7185"
                  gyroscope
                  flipOnClick
                  altText="BatchFlow Direct Contact Pass — click to view hours and guarantees"
                  backContent={
                    <div
                      className="h-full w-full p-6 flex flex-col justify-between text-[#FDF2F4]"
                      style={{
                        background:
                          'linear-gradient(150deg, rgba(38, 8, 19, 0.96) 0%, rgba(14, 3, 7, 0.98) 100%)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FDA4AF]">
                          BatchFlow Direct
                        </span>
                        <span className="text-xs font-mono-num text-rose-200/60">Flip back ↻</span>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5 text-left">
                        <div className="rounded-xl border border-rose-200/15 bg-black/25 p-2.5">
                          <span className="block text-[10px] font-mono-num text-rose-200/60 uppercase">
                            Hours
                          </span>
                          <span className="block text-sm font-semibold text-white mt-0.5">
                            9 AM – 9 PM
                          </span>
                          <span className="block text-[10px] font-mono-num text-[#FB7185]">IST</span>
                        </div>
                        <div className="rounded-xl border border-rose-200/15 bg-black/25 p-2.5">
                          <span className="block text-[10px] font-mono-num text-rose-200/60 uppercase">
                            UPI Cut
                          </span>
                          <span className="block text-sm font-semibold text-white mt-0.5">₹0</span>
                          <span className="block text-[10px] font-mono-num text-[#34D399]">
                            0% Fee
                          </span>
                        </div>
                        <div className="rounded-xl border border-rose-200/15 bg-black/25 p-2.5">
                          <span className="block text-[10px] font-mono-num text-rose-200/60 uppercase">
                            Setup
                          </span>
                          <span className="block text-sm font-semibold text-white mt-0.5">
                            Same Day
                          </span>
                          <span className="block text-[10px] font-mono-num text-[#FB7185]">Live</span>
                        </div>
                      </div>

                      <p className="text-[11px] font-mono-num text-rose-200/70">
                        Every ticket reaches {SUPPORT_EMAIL} &amp; Admin Inbox.
                      </p>
                    </div>
                  }
                >
                  <div
                    className="h-full w-full p-5 sm:p-6 flex flex-col justify-between text-[#FDF2F4]"
                    style={{
                      background:
                        'radial-gradient(110% 100% at 95% 5%, rgba(225, 29, 72, 0.34) 0%, rgba(38, 8, 19, 0.94) 50%, #0E0307 100%)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-mono-num uppercase tracking-[0.16em] text-[#FDA4AF]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                          <span>Direct Support Line</span>
                        </span>
                        <p className="mt-1 font-ruby-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
                          {SUPPORT_PHONE_DISPLAY}
                        </p>
                      </div>
                      <span className="text-sm font-mono-num text-rose-200/45">*</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs font-mono-num text-rose-100/85">
                      <span className="truncate">{SUPPORT_EMAIL}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          copyValue(SUPPORT_EMAIL, 'email', 'Email address');
                        }}
                        className="rounded-full border border-rose-200/20 bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] text-white shrink-0 cursor-pointer transition-colors"
                      >
                        {copiedKey === 'email' ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-rose-200/12">
                      <a
                        href={quickWhatsAppDirect}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        data-cursor="wa"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] hover:bg-[#15803D] px-3.5 py-1.5 text-[11px] font-semibold text-white transition-colors"
                      >
                        <WhatsappLogo size={14} weight="fill" />
                        <span>WhatsApp Chat</span>
                      </a>
                      <span className="text-[11px] font-mono-num text-rose-200/60">
                        Click pass to flip ↻
                      </span>
                    </div>
                  </div>
                </TiltedCard>
              </div>

              {/* Minimal Direct Portal Pills Matching Homepage */}
              <div
                data-reveal=""
                style={{ '--rd': '280ms' } as CSSProperties}
                className="flex flex-wrap items-center gap-2 pt-1"
              >
                <Link
                  href="/register"
                  data-cursor="cta"
                  className="rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-1.5 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] transition-colors backdrop-blur-sm"
                >
                  Tutor Sign Up →
                </Link>
                <Link
                  href="/join"
                  data-cursor="cta"
                  className="rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-1.5 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] transition-colors backdrop-blur-sm"
                >
                  Parent Invite →
                </Link>
                <Link
                  href="/student-login"
                  data-cursor="cta"
                  className="rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-1.5 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] transition-colors backdrop-blur-sm"
                >
                  Student PIN →
                </Link>
                <Link
                  href="/login"
                  data-cursor="cta"
                  className="rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#260912]/80 px-3.5 py-1.5 text-xs font-medium text-[#1B0D11] dark:text-rose-100 hover:border-[#BE123C] transition-colors backdrop-blur-sm"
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
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[10.5px] font-mono-num font-semibold uppercase tracking-[0.14em] text-[#059669] dark:text-[#34D399]">
                              Ticket Confirmed · {submittedResult.ticketId}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyValue(submittedResult.ticketId, 'ticket', 'Ticket ID')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-rose-950/15 dark:border-rose-200/15 text-[11px] font-mono-num text-[#5E454C] dark:text-rose-200/80 cursor-pointer"
                            >
                              {copiedKey === 'ticket' ? <Check size={11} /> : <Copy size={11} />}
                              <span>{copiedKey === 'ticket' ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                          <h2 className="mt-3 text-2xl font-semibold tracking-[-0.025em] text-[#1B0D11] dark:text-white">
                            {submittedResult.emailDelivered
                              ? `Message delivered for ${submittedResult.name}`
                              : `Saved under ${submittedResult.topic}`}
                          </h2>
                        </div>
                        <CheckCircle
                          size={30}
                          weight="fill"
                          className="text-[#059669] dark:text-[#34D399] shrink-0"
                        />
                      </div>

                      <p className="text-sm leading-relaxed text-[#5E454C] dark:text-rose-100/80 max-w-[54ch]">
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
                          className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full bg-[#16A34A] hover:bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white transition-colors"
                        >
                          <WhatsappLogo size={17} weight="fill" />
                          <span>WhatsApp</span>
                        </a>
                        <a
                          href={buildGmailComposeLink(submittedResult)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#1B0D11] dark:text-white hover:bg-white transition-colors"
                        >
                          <EnvelopeSimple size={17} />
                          <span>Gmail Web</span>
                        </a>
                        <a
                          href={buildMailtoLink(submittedResult)}
                          className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#1B0D11] dark:text-white hover:bg-white transition-colors"
                        >
                          <PaperPlaneTilt size={17} />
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
                          className="min-h-[42px] inline-flex items-center gap-2 rounded-full border border-rose-950/15 dark:border-rose-200/15 px-5 py-2 text-xs font-semibold text-[#1B0D11] dark:text-white cursor-pointer"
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
                        <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#1B0D11] dark:text-white">
                          Send a <em className="font-ruby-italic font-normal text-[#BE123C] dark:text-[#FDA4AF]">message</em>
                        </h2>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[10.5px] font-mono-num text-[#059669] dark:text-[#34D399]">
                          {emailConfigured === false ? 'Admin inbox ready' : 'Email + WhatsApp verified'}
                        </span>
                      </div>

                      {/* Compact Single-Row Topic Pills */}
                      <div className="flex flex-wrap gap-1.5">
                        {TOPIC_OPTIONS.map((topic) => {
                          const active = topic.id === selectedTopicId;
                          return (
                            <button
                              key={topic.id}
                              type="button"
                              onClick={() => setSelectedTopicId(topic.id)}
                              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                                active
                                  ? 'bg-[#BE123C] text-white shadow-xs'
                                  : 'border border-rose-950/12 dark:border-rose-200/15 bg-white/75 dark:bg-white/[0.04] text-[#5E454C] dark:text-rose-200/75 hover:border-[#BE123C]/50 hover:text-[#1B0D11] dark:hover:text-white'
                              }`}
                            >
                              {topic.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Row 1: Name & Mobile */}
                      <div className="grid gap-3.5 sm:grid-cols-2 min-w-0">
                        <div className="min-w-0 space-y-1">
                          <label
                            htmlFor="contact-name"
                            className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#5E454C] dark:text-rose-200/70"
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
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm text-[#1B0D11] dark:text-white placeholder:text-[#8F747B] dark:placeholder:text-rose-200/35 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition"
                          />
                          {formErrors.name && (
                            <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                              {formErrors.name}
                            </p>
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="contact-phone"
                              className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#5E454C] dark:text-rose-200/70"
                            >
                              WhatsApp / Mobile *
                            </label>
                            <span
                              className={`text-[11px] font-mono-num font-semibold ${
                                phone.length === 10
                                  ? 'text-[#059669] dark:text-[#34D399]'
                                  : phone.length > 0
                                    ? 'text-amber-600'
                                    : 'text-[#8F747B] dark:text-rose-200/40'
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
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm font-mono-num text-[#1B0D11] dark:text-white placeholder:text-[#8F747B] dark:placeholder:text-rose-200/35 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition"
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
                        <div className="min-w-0 space-y-1">
                          <label
                            htmlFor="contact-email"
                            className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#5E454C] dark:text-rose-200/70"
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
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm text-[#1B0D11] dark:text-white placeholder:text-[#8F747B] dark:placeholder:text-rose-200/35 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition"
                          />
                          {formErrors.email && (
                            <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                              {formErrors.email}
                            </p>
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="contact-institute"
                              className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#5E454C] dark:text-rose-200/70"
                            >
                              Class name
                            </label>
                            <span className="text-[11px] text-[#8F747B] dark:text-rose-200/40">
                              Optional
                            </span>
                          </div>
                          <input
                            id="contact-institute"
                            type="text"
                            value={instituteName}
                            onChange={(e) => setInstituteName(e.target.value)}
                            placeholder="Apex Coaching Classes"
                            className="w-full min-h-[44px] rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 px-3.5 py-2 text-sm text-[#1B0D11] dark:text-white placeholder:text-[#8F747B] dark:placeholder:text-rose-200/35 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition"
                          />
                        </div>
                      </div>

                      {/* Message */}
                      <div className="space-y-1">
                        <label
                          htmlFor="contact-message"
                          className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#5E454C] dark:text-rose-200/70"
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
                          className="w-full rounded-xl border border-rose-950/14 dark:border-rose-200/15 bg-white/85 dark:bg-[#0E0307]/80 p-3.5 text-sm leading-relaxed text-[#1B0D11] dark:text-white placeholder:text-[#8F747B] dark:placeholder:text-rose-200/35 outline-none focus-visible:border-[#BE123C] dark:focus-visible:border-[#FDA4AF] focus-visible:ring-2 focus-visible:ring-[#E11D48]/25 transition"
                        />
                        {formErrors.message && (
                          <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                            {formErrors.message}
                          </p>
                        )}
                      </div>

                      {/* Submit Action */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-rose-950/10 dark:border-rose-200/10 pt-4">
                        <span className="inline-flex items-center gap-2 text-xs text-[#5E454C] dark:text-rose-200/70">
                          <ShieldCheck
                            size={16}
                            weight="fill"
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
                              className="ruby-pill-cta w-full sm:w-auto justify-between sm:justify-center disabled:opacity-60 cursor-pointer"
                            >
                              <span>{submitting ? 'Sending...' : 'Send message'}</span>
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

              <div className="grid grid-cols-3 gap-8 sm:gap-12 text-xs">
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
                    Portals
                  </p>
                  <div className="flex flex-col gap-1.5 text-[#3F101E] dark:text-rose-100/85">
                    <Link href="/register" className="hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Tutor Sign Up
                    </Link>
                    <Link href="/join" className="hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Parent Invite Join
                    </Link>
                    <Link href="/student-login" className="hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Student PIN Login
                    </Link>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
                    Platform
                  </p>
                  <div className="flex flex-col gap-1.5 text-[#3F101E] dark:text-rose-100/85">
                    <Link href="/#features" className="hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Capabilities
                    </Link>
                    <Link href="/#showcase" className="hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Live Portals
                    </Link>
                    <Link href="/#pricing" className="hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Plans &amp; Fees
                    </Link>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#765F66] dark:text-rose-200/60">
                    Legal &amp; Access
                  </p>
                  <div className="flex flex-col gap-1.5 text-[#3F101E] dark:text-rose-100/85">
                    <Link href="/login" className="hover:text-[#BE123C] dark:hover:text-white transition-colors">
                      Account Login
                    </Link>
                    <button
                      type="button"
                      onClick={() => setLegalModal('privacy')}
                      className="text-left hover:text-[#BE123C] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      Privacy policy
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegalModal('terms')}
                      className="text-left hover:text-[#BE123C] dark:hover:text-white transition-colors cursor-pointer"
                    >
                      Terms of use
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-rose-950/10 dark:border-rose-200/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#765F66] dark:text-rose-200/60">
              <span>© {currentYear} BatchFlow · Coaching Management OS.</span>
              <span className="inline-flex items-center gap-1 text-amber-500">
                <Star size={14} weight="fill" /> Zero Gateway Commission
              </span>
            </div>
          </footer>
        </section>
      </div>

      {/* Privacy & Terms Dialog */}
      <AnimatePresence>
        {legalModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_ASC }}
            onClick={() => setLegalModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={legalModal === 'privacy' ? 'Privacy policy' : 'Terms of use'}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.22, ease: EASE_ASC }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-6 sm:p-7 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4 border-b border-rose-950/10 dark:border-rose-200/10 pb-4">
                <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#1B0D11] dark:text-white">
                  {legalModal === 'privacy' ? 'Privacy summary' : 'Terms of service summary'}
                </h2>
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  className="min-h-[36px] rounded-full border border-rose-950/15 dark:border-rose-200/15 px-3.5 py-1 text-xs font-medium text-[#5E454C] dark:text-rose-200/80 hover:text-[#1B0D11] dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#5E454C] dark:text-rose-100/80">
                {legalModal === 'privacy'
                  ? 'Inquiries sent on this page are stored solely for responding to your coaching setup request and routing notifications to the BatchFlow founder inbox. Each tuition workspace isolates student, parent, attendance, and fee records with row level security.'
                  : 'Coaching classes keep ownership of student rosters, direct UPI QR collections, and uploaded materials. Free workspaces support up to 20 active students with optional upgrades to Pro or Institute plans.'}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
