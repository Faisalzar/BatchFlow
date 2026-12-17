'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CaretDown,
  Check,
  CheckCircle,
  Clock,
  Copy,
  EnvelopeSimple,
  List,
  PaperPlaneTilt,
  ShieldCheck,
  WhatsappLogo,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { KineticWaveField } from '@/components/contact/KineticWaveField';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { getLocalTimeHHMM, WORKSPACE_TIMEZONE } from '@/lib/attendance-eod';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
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

interface TopicPreset {
  id: string;
  label: string;
  topicValue: string;
  checklist: [string, string, string];
  placeholderHint: string;
}

interface BatchScaleOption {
  id: 'free' | 'pro' | 'institute';
  shortLabel: string;
  rangeLabel: string;
  planLabel: string;
  priceLabel: string;
  waveEnergy: number;
  summary: string;
}

const TOPIC_PRESETS: TopicPreset[] = [
  {
    id: 'launch',
    label: 'New class launch',
    topicValue: 'New Coaching Class Onboarding',
    checklist: [
      'Generate custom class URL and parent invite code',
      'Configure standards, Morning or Evening slots, and UPI ID',
      'Issue initial student IDs and four digit login PINs',
    ],
    placeholderHint:
      'Share your standards (KG to 10th, 11th & 12th, JEE / NEET), batch timings, or setup questions...',
  },
  {
    id: 'upgrade',
    label: 'Pro or Institute',
    topicValue: 'Pro / Institute Plan Upgrade',
    checklist: [
      'Review student quota expansion and batch limits',
      'Enable teaching staff permissions with fee privacy',
      'Verify monthly installment plans and expense tracking',
    ],
    placeholderHint:
      'Share expected student count, branch count, or custom plan questions...',
  },
  {
    id: 'migration',
    label: 'Student migration',
    topicValue: 'Bulk Student Migration',
    checklist: [
      'Format your active student roster and parent numbers',
      'Align enrollment dates so prior billing months stay clear',
      'Verify automatic parent portal linking by mobile number',
    ],
    placeholderHint:
      'Tell us roughly how many students and registers you plan to move over...',
  },
  {
    id: 'access',
    label: 'Portal access',
    topicValue: 'Parent / Student Access Help',
    checklist: [
      'Verify coaching invite code and student access PIN',
      'Check parent mobile linkage or account recovery OTP',
      'Confirm attendance, fee ledger, and PDF views match',
    ],
    placeholderHint:
      'Mention your coaching class name, mobile number, or sign in question...',
  },
  {
    id: 'support',
    label: 'Technical support',
    topicValue: 'Technical Support',
    checklist: [
      'Inspect workspace records and recent status logs',
      'Test attendance marking, UPI receipt PDF, or alerts',
      'Send step by step resolution on WhatsApp or email',
    ],
    placeholderHint:
      'Describe which screen you were on and what you expected to happen...',
  },
];

const BATCH_SCALES: BatchScaleOption[] = [
  {
    id: 'free',
    shortLabel: '<= 20',
    rangeLabel: 'Up to 20 students',
    planLabel: 'Free tier',
    priceLabel: '₹0 / month',
    waveEnergy: 0.36,
    summary: 'Independent tutors running one batch with attendance, cash and UPI fees, and parent updates',
  },
  {
    id: 'pro',
    shortLabel: '21–200',
    rangeLabel: '21–200 students',
    planLabel: 'Pro tier',
    priceLabel: '₹999 / month',
    waveEnergy: 0.64,
    summary: 'Growing classes using full fee reminders, homework photos, timed quizzes, and branded report PDFs',
  },
  {
    id: 'institute',
    shortLabel: '200+',
    rangeLabel: '200+ students',
    planLabel: 'Institute tier',
    priceLabel: '₹2,999 / month',
    waveEnergy: 0.96,
    summary: 'Large centers running staff permissions, QR door check in kiosks, and custom onboarding',
  },
];

const SESSION_FORMATS = ['Morning batch', 'Evening batch', 'Weekly tests', 'Study materials'] as const;

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: 'Request lands directly on the founder desk',
    desc: 'Every submission receives a tracked reference ID and routes immediately to zariwalafaisal@gmail.com and the Admin Inbox.',
  },
  {
    step: '02',
    title: 'Batch architecture calibrated to your classes',
    desc: 'We verify standards from KG to Jr. College, Morning and Evening batch slots, register import format, and quota headroom.',
  },
  {
    step: '03',
    title: 'Zero-commission workspace launches the same day',
    desc: 'Direct parent UPI QR receipts, 1-tap attendance, EOD automation, and parent WhatsApp notices go live cleanly.',
  },
];

const CONTACT_FAQS = [
  {
    q: 'Does BatchFlow take a commission on UPI student fees?',
    a: 'No. Parents pay directly to your UPI ID or QR code and the money settles into your bank account with ₹0 gateway charges.',
  },
  {
    q: 'Can our coaching institute move existing paper or Excel registers?',
    a: 'Yes. Launch your workspace in under a minute, define standards from KG to 10th, 11th and 12th, JEE / NEET, or college courses, and ask our team here for migration assistance.',
  },
  {
    q: 'How quickly does support reply in Indian Standard Time?',
    a: 'Messages submitted here or sent directly to +91 88796 06491 are typically answered the same day between 9:00 AM and 9:00 PM IST.',
  },
  {
    q: 'Can we add assistant teachers without exposing total fee collections?',
    a: 'Yes. On multi staff workspaces you can grant attendance, homework, and quiz permissions while keeping fee collections and bank details private to the class owner.',
  },
  {
    q: 'How do parents and students sign in after onboarding?',
    a: 'Parents join once through your invite link using their mobile number, and students sign in with a tutor issued Student ID and four digit PIN.',
  },
  {
    q: 'What happens when our institute crosses 200 active students?',
    a: 'Reach out here with your expected batch size so our desk can expand your quota seamlessly without interrupting active student attendance or fee ledgers.',
  },
];

const TAGLINE_WORDS =
  'Every attendance register, direct bank UPI receipt, and parent update belongs cleanly under your own coaching roof without middleman fees or manual paperwork'.split(
    ' '
  );

function computeIstDeskState(hhmm: string | null): { isOpen: boolean; statusText: string; etaText: string } {
  if (!hhmm) {
    return {
      isOpen: true,
      statusText: 'Desk hours · 9:00 AM – 9:00 PM IST',
      etaText: 'Same day response on WhatsApp & email',
    };
  }
  const hour = Number.parseInt(hhmm.slice(0, 2), 10);
  const isOpen = Number.isFinite(hour) && hour >= 9 && hour < 21;
  return isOpen
    ? {
        isOpen: true,
        statusText: `Desk open · ${hhmm} IST`,
        etaText: 'Active onboarding hours until 9:00 PM IST',
      }
    : {
        isOpen: false,
        statusText: `After hours · ${hhmm} IST`,
        etaText: 'Queued for 9:00 AM IST morning review',
      };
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

/**
 * Scroll-driven editorial word cascade respecting reduced motion without hiding fallback copy.
 */
function TaglineRevealSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const [revealedCount, setRevealedCount] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const node = sectionRef.current;
    if (!node) return;

    const timerIds: number[] = [];
    let hasTriggered = false;

    const runWave = () => {
      if (hasTriggered) return;
      hasTriggered = true;
      TAGLINE_WORDS.forEach((_, idx) => {
        const id = window.setTimeout(() => {
          setRevealedCount((prev) => Math.max(prev, idx + 1));
        }, idx * 36);
        timerIds.push(id);
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          runWave();
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      timerIds.forEach((id) => window.clearTimeout(id));
    };
  }, [prefersReducedMotion]);

  return (
    <section
      ref={sectionRef}
      className="py-16 sm:py-24 px-5 sm:px-8 lg:px-12 border-t border-[#09090B]/[0.08] dark:border-white/[0.08]"
    >
      <div className="max-w-3xl">
        <p className="text-[11px] font-mono-num uppercase tracking-[0.18em] text-[#52525B] dark:text-[#94A3B8] mb-5">
          Architecture Promise
        </p>
        <p className="text-2xl sm:text-3xl lg:text-[2.25rem] font-medium tracking-[-0.028em] leading-[1.2] text-balance text-[#09090B] dark:text-[#F8FAFC]">
          {TAGLINE_WORDS.map((word, idx) => {
            const visible = prefersReducedMotion || idx < revealedCount;
            return (
              <span
                key={`${word}-${idx}`}
                className={`inline-block mr-[0.26em] transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  visible ? 'opacity-100' : 'opacity-25'
                }`}
              >
                {word}
              </span>
            );
          })}
        </p>
      </div>
    </section>
  );
}

export default function ContactPage() {
  const { ready, currentUser } = useClassora();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const prefersReducedMotion = useReducedMotion();

  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  // Form & workspace calibration state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [instituteName, setInstituteName] = useState('');
  const [message, setMessage] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('launch');
  const [selectedScaleId, setSelectedScaleId] = useState<BatchScaleOption['id']>('pro');
  const [selectedFormats, setSelectedFormats] = useState<string[]>(['Morning batch', 'Evening batch']);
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
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [copiedKey, setCopiedKey] = useState<'email' | 'ticket' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [istTimeHHMM, setIstTimeHHMM] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

  const nameInputRef = useRef<HTMLInputElement | null>(null);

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

  const activePreset = useMemo(
    () => TOPIC_PRESETS.find((p) => p.id === selectedPresetId) ?? TOPIC_PRESETS[0],
    [selectedPresetId]
  );

  const activeScale = useMemo(
    () => BATCH_SCALES.find((s) => s.id === selectedScaleId) ?? BATCH_SCALES[1],
    [selectedScaleId]
  );

  const deskState = useMemo(() => computeIstDeskState(istTimeHHMM), [istTimeHHMM]);

  const toggleFormat = (fmt: string) => {
    setSelectedFormats((prev) =>
      prev.includes(fmt) ? prev.filter((item) => item !== fmt) : [...prev, fmt]
    );
  };

  const focusDispatchConsole = (scaleId?: BatchScaleOption['id']) => {
    if (scaleId) {
      setSelectedScaleId(scaleId);
      setSelectedPresetId('upgrade');
    }
    const target = document.getElementById('setup-desk');
    target?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    window.setTimeout(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    }, prefersReducedMotion ? 20 : 420);
  };

  const copyValue = async (text: string, key: 'email' | 'ticket', label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`${label} copied`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      toast.error('Copy failed. Please highlight and copy manually.');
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
      nextErrors.message = 'Add at least 8 characters describing your batch or question.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      const firstErr = Object.values(nextErrors)[0];
      if (firstErr) toast.error(firstErr);
      return;
    }

    setFormErrors({});
    setSubmitting(true);

    const contextHeader = [
      `[Plan Scale: ${activeScale.planLabel} (${activeScale.rangeLabel} · ${activeScale.priceLabel})]`,
      ...(selectedFormats.length > 0 ? [`[Focus: ${selectedFormats.join(', ')}]`] : []),
    ].join(' ');
    const compiledMessage = `${contextHeader}\n\n${cleanMessage}`;

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          topic: activePreset.topicValue,
          instituteName: cleanInstitute || undefined,
          message: compiledMessage,
          honeypot,
          botToken,
        }),
      });
      const data = await response.json();

      if (!response.ok || !data?.ok) {
        toast.error(data?.error || 'Could not dispatch your setup inquiry.');
        setSubmitting(false);
        return;
      }

      const result: SubmittedContactResult = {
        ticketId: data.ticketId || `BF-${Date.now().toString(36).toUpperCase()}`,
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        topic: activePreset.topicValue,
        instituteName: cleanInstitute,
        message: compiledMessage,
        emailDelivered: Boolean(data.emailDelivered),
        savedToDb: Boolean(data.savedToDb),
        recipientEmail: data.recipientEmail || SUPPORT_EMAIL,
      };
      setSubmittedResult(result);
      toast.success(
        result.emailDelivered
          ? `Ticket ${result.ticketId} dispatched to founder inbox`
          : `Ticket ${result.ticketId} saved to Admin Inbox`
      );
    } catch {
      toast.error('Network issue while sending inquiry. Please try WhatsApp directly below.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickWhatsAppDirect = useMemo(() => {
    const quickText = [
      'Hello BatchFlow team,',
      `Topic: ${activePreset.topicValue}`,
      `Batch scale: ${activeScale.rangeLabel} (${activeScale.priceLabel})`,
      ...(instituteName.trim() ? [`Class: ${instituteName.trim()}`] : []),
      ...(selectedFormats.length ? [`Focus: ${selectedFormats.join(', ')}`] : []),
    ].join('\n');
    return `https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(quickText)}`;
  }, [activePreset.topicValue, activeScale.priceLabel, activeScale.rangeLabel, instituteName, selectedFormats]);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#EEF2F7] dark:bg-[#030508] text-[#09090B] dark:text-[#F8FAFC] transition-[background-color,color] duration-300">
      {/* Live OGL WebGL Ambient Backdrop — Fixed Full Hero Horizon */}
      <div className="fixed inset-x-0 top-0 h-[100svh] z-0 pointer-events-none">
        <KineticWaveField intensity={activeScale.waveEnergy} isDark={isDark} className="w-full h-full" />
        {/* Smooth bottom fade into page ground so transition out of the hero horizon stays effortless */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-b from-transparent via-[#EEF2F7]/75 to-[#EEF2F7] dark:via-[#030508]/80 dark:to-[#030508]"
        />
      </div>

      {/* Floating Liquid-Glass Header (MotionSites 3-Column Spec) */}
      <header className="sticky top-0 z-40 px-4 sm:px-6 lg:px-8 pt-4">
        <div className="mx-auto max-w-[1360px] flex items-center justify-between gap-3">
          {/* Left: Liquid-Glass Brand Pill */}
          <Link
            href="/"
            aria-label="BatchFlow Home"
            className="relative group inline-flex items-center gap-2.5 rounded-full px-3.5 py-2 min-h-[44px] bg-white/70 dark:bg-white/[0.04] backdrop-blur-md border border-[#09090B]/[0.1] dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
          >
            <ClassoraLogo size="sm" subtitle="Tuition & Coaching OS" hideSubtitleOnMobile />
          </Link>

          {/* Center: Desktop Liquid-Glass Navigation Rail */}
          <nav
            aria-label="Contact page sections"
            className="hidden md:inline-flex items-center gap-1 rounded-full p-1.5 bg-white/70 dark:bg-white/[0.04] backdrop-blur-md border border-[#09090B]/[0.1] dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
          >
            <Link
              href="/"
              className="rounded-full px-3.5 py-1.5 min-h-[34px] inline-flex items-center gap-1.5 text-[13px] font-medium text-[#3F3F46] dark:text-[#CBD5E1] hover:text-[#09090B] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] transition-[background-color,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <ArrowLeft size={13} weight="bold" className="shrink-0" />
              <span>Home</span>
            </Link>
            <a
              href="#setup-desk"
              className="rounded-full px-3.5 py-1.5 min-h-[34px] inline-flex items-center text-[13px] font-medium text-[#3F3F46] dark:text-[#CBD5E1] hover:text-[#09090B] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] transition-[background-color,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              Console
            </a>
            <a
              href="#workflow"
              className="rounded-full px-3.5 py-1.5 min-h-[34px] inline-flex items-center text-[13px] font-medium text-[#3F3F46] dark:text-[#CBD5E1] hover:text-[#09090B] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] transition-[background-color,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              Workflow
            </a>
            <a
              href="#faq"
              className="rounded-full px-3.5 py-1.5 min-h-[34px] inline-flex items-center text-[13px] font-medium text-[#3F3F46] dark:text-[#CBD5E1] hover:text-[#09090B] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] transition-[background-color,color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              Answers
            </a>
          </nav>

          {/* Right: Theme Switch + Primary Launch CTA + Mobile Drawer Button */}
          <div className="flex items-center gap-2.5">
            <div className="rounded-full p-1 bg-white/70 dark:bg-white/[0.04] backdrop-blur-md border border-[#09090B]/[0.1] dark:border-white/[0.14]">
              <ThemeToggle />
            </div>

            <Link
              href={isAuthenticatedUser ? dashboardHref : '/register'}
              className="hidden sm:inline-flex items-center gap-2 rounded-full min-h-[44px] px-5 py-2.5 text-[13px] font-semibold bg-[#09090B] text-white hover:bg-[#1D4ED8] dark:bg-white dark:text-[#05070B] dark:hover:bg-[#DBEAFE] transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
            >
              <span>{isAuthenticatedUser ? 'Open portal' : 'Start free'}</span>
              <ArrowRight size={14} weight="bold" className="shrink-0" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/75 dark:bg-white/[0.06] backdrop-blur-md border border-[#09090B]/[0.12] dark:border-white/[0.16] text-[#09090B] dark:text-white transition-[transform,background-color] duration-200 active:scale-[0.95] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              {mobileMenuOpen ? <X size={18} weight="bold" /> : <List size={18} weight="bold" />}
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Frosted Mobile Drawer Overlay (Animated + Escape dismissible) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="fixed inset-0 z-50 md:hidden flex flex-col justify-between bg-[#EEF2F7]/95 dark:bg-[#030508]/95 backdrop-blur-2xl p-6"
          >
            <div className="flex items-center justify-between">
              <ClassoraLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center w-11 h-11 rounded-full border border-[#09090B]/15 dark:border-white/20 text-[#09090B] dark:text-white cursor-pointer"
              >
                <X size={20} weight="bold" />
              </button>
            </div>

            <nav aria-label="Mobile menu" className="flex flex-col divide-y divide-[#09090B]/10 dark:divide-white/10">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="py-5 text-2xl font-medium tracking-[-0.02em] text-[#09090B] dark:text-white flex items-center justify-between"
              >
                <span>Back to Home</span>
                <ArrowLeft size={20} />
              </Link>
              <a
                href="#setup-desk"
                onClick={() => setMobileMenuOpen(false)}
                className="py-5 text-2xl font-medium tracking-[-0.02em] text-[#09090B] dark:text-white flex items-center justify-between"
              >
                <span>Setup Console</span>
                <ArrowRight size={20} />
              </a>
              <a
                href="#workflow"
                onClick={() => setMobileMenuOpen(false)}
                className="py-5 text-2xl font-medium tracking-[-0.02em] text-[#09090B] dark:text-white flex items-center justify-between"
              >
                <span>Onboarding Workflow</span>
                <ArrowRight size={20} />
              </a>
              <a
                href="#faq"
                onClick={() => setMobileMenuOpen(false)}
                className="py-5 text-2xl font-medium tracking-[-0.02em] text-[#09090B] dark:text-white flex items-center justify-between"
              >
                <span>Questions & Tiers</span>
                <ArrowRight size={20} />
              </a>
            </nav>

            <div className="space-y-3">
              <Link
                href={isAuthenticatedUser ? dashboardHref : '/register'}
                onClick={() => setMobileMenuOpen(false)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full bg-[#09090B] text-white dark:bg-white dark:text-[#05070B] text-sm font-semibold"
              >
                <span>{isAuthenticatedUser ? 'Go to dashboard' : 'Launch free workspace'}</span>
                <ArrowRight size={16} weight="bold" />
              </Link>
              <div className="flex items-center justify-between text-xs font-mono-num text-[#52525B] dark:text-[#94A3B8] pt-2">
                <Link href="/login" onClick={() => setMobileMenuOpen(false)} className="py-2 underline">
                  Tutor & Parent Login
                </Link>
                <Link href="/student-login" onClick={() => setMobileMenuOpen(false)} className="py-2 underline">
                  Student PIN
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Architectural Rail Container (Vertical 1px Studio Bounds) */}
      <main className="relative z-10 mx-auto max-w-[1360px] border-x border-[#09090B]/[0.08] dark:border-white/[0.08]">
        {/* SECTION 1 — Agent Wave Theatrical Opening Fold */}
        <section className="relative min-h-[calc(100svh-84px)] flex flex-col justify-between px-5 sm:px-8 lg:px-12 pt-10 sm:pt-16 pb-0">
          {/* Top Coordinate Telemetry Strip (Unboxed — No Pill Clutter) */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#09090B]/[0.08] dark:border-white/[0.1] pb-5">
            <div className="flex items-center gap-2.5 text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#3F3F46] dark:text-[#CBD5E1]">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full shrink-0 ${
                  deskState.isOpen ? 'bg-[#16A34A]' : 'bg-[#D97706]'
                }`}
              />
              <span>{deskState.statusText}</span>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
              <span>0% UPI FEE</span>
              <span aria-hidden="true" className="opacity-40">/</span>
              <span>SAME-DAY SETUP</span>
              <span aria-hidden="true" className="hidden sm:inline opacity-40">/</span>
              <span className="hidden sm:inline">{SUPPORT_PHONE_DISPLAY}</span>
            </div>
          </div>

          {/* Center-Lower Editorial Headline & Direct CTA Stage */}
          <div className="my-auto py-12 sm:py-16 lg:py-20 max-w-4xl">
            <motion.h1
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: EASE_OUT }}
              className="text-[clamp(2.45rem,5.7vw,4.9rem)] font-medium tracking-[-0.04em] leading-[0.98] text-[#09090B] dark:text-white"
            >
              Run every batch{' '}
              <span className="block text-[#52525B] dark:text-[#94A3B8]">without commission.</span>
            </motion.h1>

            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08, ease: EASE_OUT }}
              className="mt-6 max-w-[44ch] text-base sm:text-lg leading-[1.6] text-[#3F3F46] dark:text-[#CBD5E1]"
            >
              Speak directly with the BatchFlow onboarding desk. Launch your tuition workspace, bring over active registers, or calibrate capacity to 200+ students in one session.
            </motion.p>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.14, ease: EASE_OUT }}
              className="mt-8 flex flex-wrap items-center gap-3.5"
            >
              <button
                type="button"
                onClick={() => focusDispatchConsole()}
                className="min-h-[48px] inline-flex items-center gap-2.5 rounded-full bg-[#09090B] hover:bg-[#1D4ED8] dark:bg-white dark:hover:bg-[#DBEAFE] text-white dark:text-[#05070B] px-6 py-3 text-sm font-semibold transition-[background-color,color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
              >
                <span>Configure setup inquiry</span>
                <ArrowRight size={16} weight="bold" className="shrink-0" />
              </button>

              <a
                href={quickWhatsAppDirect}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-sm font-medium bg-white/75 dark:bg-white/[0.06] backdrop-blur-md border border-[#09090B]/[0.12] dark:border-white/[0.18] text-[#09090B] dark:text-white hover:bg-white dark:hover:bg-white/[0.12] transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]"
              >
                <WhatsappLogo size={18} weight="fill" className="text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                <span>WhatsApp {SUPPORT_PHONE_DISPLAY}</span>
              </a>
            </motion.div>
          </div>

          {/* Bottom Interactive Wave Calibrator Dock (Drives Live OGL Shader + Pre-Selects Plan Scale) */}
          <div className="border-t border-[#09090B]/[0.1] dark:border-white/[0.12] bg-white/65 dark:bg-[#05070B]/70 backdrop-blur-xl -mx-5 sm:-mx-8 lg:-mx-12 px-5 sm:px-8 lg:px-12 py-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
                <span className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8] shrink-0">
                  Calibrate capacity
                </span>

                <div
                  role="radiogroup"
                  aria-label="Student batch size selector"
                  className="inline-flex flex-wrap sm:flex-nowrap items-center gap-1 rounded-full p-1 bg-[#E2E8F0]/70 dark:bg-white/[0.05] border border-[#09090B]/[0.08] dark:border-white/[0.1]"
                >
                  {BATCH_SCALES.map((scale) => {
                    const active = scale.id === selectedScaleId;
                    return (
                      <button
                        key={scale.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSelectedScaleId(scale.id)}
                        className={`relative min-h-[38px] whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-mono-num font-medium transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                          active
                            ? 'text-white dark:text-[#05070B]'
                            : 'text-[#3F3F46] dark:text-[#CBD5E1] hover:text-[#09090B] dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="heroScaleThumb"
                            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                            className="absolute inset-0 rounded-full bg-[#09090B] dark:bg-white"
                          />
                        )}
                        <span className="relative z-10 flex items-center gap-1.5">
                          <span>{scale.shortLabel}</span>
                          <span aria-hidden="true" className="opacity-40">
                            ·
                          </span>
                          <span className="opacity-75">{scale.priceLabel.replace(' / month', '/mo')}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 sm:gap-4 text-xs font-mono-num text-[#3F3F46] dark:text-[#CBD5E1] shrink-0">
                <span className="whitespace-nowrap">
                  Recommended: <strong className="font-semibold text-[#09090B] dark:text-white">{activeScale.planLabel}</strong> ({activeScale.rangeLabel})
                </span>
                <span className="whitespace-nowrap text-[#1D4ED8] dark:text-[#60A5FA] font-semibold">₹0 UPI gateway fee</span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2 — Unified Monolithic Spatial Dispatch Console (Architectural Split Plane — Zero Box Clutter) */}
        <section
          id="setup-desk"
          className="scroll-mt-24 border-t border-[#09090B]/[0.08] dark:border-white/[0.1] bg-[#F8FAFC]/88 dark:bg-[#070A10]/90 backdrop-blur-xl"
        >
          <div className="grid lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#09090B]/[0.08] dark:divide-white/[0.09]">
            {/* LEFT 5 COLS — Tactile Intent Calibrator & Live Routing Manifest */}
            <aside className="lg:col-span-5 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-8">
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
                      Step 01 · Routing Preset
                    </p>
                    <h2 className="mt-1.5 text-xl sm:text-2xl font-medium tracking-[-0.025em] text-[#09090B] dark:text-white">
                      {activePreset.topicValue}
                    </h2>
                  </div>
                  <span className="text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 pt-1">
                    {activeScale.planLabel}
                  </span>
                </div>

                {/* Hairline Intent Rows (Impeccable Index Row Pattern) */}
                <div className="divide-y divide-[#09090B]/[0.08] dark:divide-white/[0.08] border-y border-[#09090B]/[0.08] dark:border-white/[0.08]">
                  {TOPIC_PRESETS.map((preset) => {
                    const selected = preset.id === selectedPresetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedPresetId(preset.id)}
                        className={`w-full min-h-[46px] py-3 px-2 flex items-center justify-between gap-3 text-left transition-[background-color,color] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                          selected
                            ? 'text-[#09090B] dark:text-white bg-[#1D4ED8]/[0.06] dark:bg-[#3B82F6]/[0.12]'
                            : 'text-[#52525B] dark:text-[#94A3B8] hover:text-[#09090B] dark:hover:text-white hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`h-4 w-0.5 rounded-full transition-colors duration-200 shrink-0 ${
                              selected ? 'bg-[#1D4ED8] dark:bg-[#60A5FA]' : 'bg-transparent'
                            }`}
                          />
                          <span className="text-sm font-medium truncate">{preset.label}</span>
                        </div>
                        <ArrowRight
                          size={14}
                          weight={selected ? 'bold' : 'regular'}
                          className={`shrink-0 transition-transform duration-200 ${
                            selected ? 'translate-x-0.5 text-[#1D4ED8] dark:text-[#60A5FA]' : 'opacity-40'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Selected Preset Checklist */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
                    Included with this track
                  </p>
                  <ul className="space-y-2">
                    {activePreset.checklist.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2.5 text-sm leading-relaxed text-[#3F3F46] dark:text-[#CBD5E1]"
                      >
                        <Check size={15} weight="bold" className="text-[#16A34A] dark:text-[#4ADE80] shrink-0 mt-1" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Live Transmission Manifest */}
                <div className="border-t border-[#09090B]/[0.08] dark:border-white/[0.08] pt-5 space-y-2.5 text-xs font-mono-num">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#52525B] dark:text-[#94A3B8]">Founder desk</span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[#09090B] dark:text-white truncate">{SUPPORT_EMAIL}</span>
                      <button
                        type="button"
                        onClick={() => copyValue(SUPPORT_EMAIL, 'email', 'Founder email')}
                        aria-label="Copy founder email address"
                        className="min-h-[30px] px-2 inline-flex items-center gap-1 rounded border border-[#09090B]/15 dark:border-white/15 text-[#3F3F46] dark:text-[#CBD5E1] hover:text-[#09090B] dark:hover:text-white transition-colors duration-200 cursor-pointer shrink-0"
                      >
                        {copiedKey === 'email' ? (
                          <Check size={12} weight="bold" className="text-[#16A34A]" />
                        ) : (
                          <Copy size={12} />
                        )}
                        <span>{copiedKey === 'email' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#52525B] dark:text-[#94A3B8]">Scale plan</span>
                    <span className="text-[#09090B] dark:text-white text-right">
                      {activeScale.rangeLabel} · {activeScale.priceLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#52525B] dark:text-[#94A3B8]">Sender preview</span>
                    <span className="text-[#09090B] dark:text-white truncate">
                      {name.trim() || 'Tuitions & Coaching Owner'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#52525B] dark:text-[#94A3B8]">Dispatch route</span>
                    <span className="text-[#16A34A] dark:text-[#4ADE80]">
                      {emailConfigured === false ? 'Admin Inbox + WhatsApp ready' : 'Email + Admin Inbox synced'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Hardware Direct Contacts */}
              <div className="border-t border-[#09090B]/[0.08] dark:border-white/[0.08] pt-5 flex flex-wrap items-center gap-3">
                <a
                  href={quickWhatsAppDirect}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[160px] min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold px-3 py-2 transition-[background-color,transform] duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]"
                >
                  <WhatsappLogo size={16} weight="fill" className="shrink-0" />
                  <span>WhatsApp Desk</span>
                </a>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`[BatchFlow] ${activePreset.topicValue}`)}`}
                  className="flex-1 min-w-[160px] min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#09090B]/15 dark:border-white/15 bg-white/70 dark:bg-white/[0.04] text-[#09090B] dark:text-white hover:bg-white dark:hover:bg-white/[0.08] text-xs font-semibold px-3 py-2 transition-[background-color,transform] duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                >
                  <EnvelopeSimple size={16} weight="regular" className="shrink-0" />
                  <span>Email Desk</span>
                </a>
              </div>
            </aside>

            {/* RIGHT 7 COLS — Borderless Architectural Composer / Live Ticket Handoff */}
            <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10">
              <AnimatePresence mode="wait">
                {submittedResult ? (
                  <motion.div
                    key="receipt-view"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                    transition={{ duration: 0.35, ease: EASE_OUT }}
                    className="space-y-6"
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-[#09090B]/[0.08] dark:border-white/[0.1] pb-5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#16A34A] dark:text-[#4ADE80]">
                            Dispatch Confirmed · {submittedResult.ticketId}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyValue(submittedResult.ticketId, 'ticket', 'Ticket ID')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#09090B]/15 dark:border-white/15 text-[11px] font-mono-num text-[#52525B] dark:text-[#94A3B8] hover:text-[#09090B] dark:hover:text-white cursor-pointer"
                          >
                            {copiedKey === 'ticket' ? <Check size={11} /> : <Copy size={11} />}
                            <span>{copiedKey === 'ticket' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                        <h3 className="mt-2 text-2xl font-medium tracking-[-0.025em] text-[#09090B] dark:text-white">
                          {submittedResult.emailDelivered
                            ? `Sent straight to the founder desk for ${submittedResult.name}`
                            : submittedResult.savedToDb
                              ? `Logged in Admin Inbox for ${submittedResult.name}`
                              : `Dispatch ticket ready for ${submittedResult.name}`}
                        </h3>
                      </div>
                      <CheckCircle size={28} weight="fill" className="text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                    </div>

                    <p className="text-sm sm:text-base leading-relaxed text-[#3F3F46] dark:text-[#CBD5E1] max-w-[60ch]">
                      {submittedResult.emailDelivered
                        ? `Your setup request for ${submittedResult.topic} has been delivered to ${submittedResult.recipientEmail}. Replies reach you at ${submittedResult.email} or +91 ${submittedResult.phone}.`
                        : `Your inquiry ticket ${submittedResult.ticketId} is recorded under ${submittedResult.topic}. You can also forward this formatted slip over WhatsApp or Gmail below.`}
                    </p>

                    <div className="grid sm:grid-cols-3 gap-3">
                      <a
                        href={buildLiveWhatsAppLink(submittedResult)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#16A34A] hover:bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white transition-[background-color,transform] duration-200 active:scale-[0.97]"
                      >
                        <WhatsappLogo size={17} weight="fill" className="shrink-0" />
                        <span>Send on WhatsApp</span>
                      </a>
                      <a
                        href={buildGmailComposeLink(submittedResult)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#09090B]/15 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-[#09090B] dark:text-white hover:bg-white dark:hover:bg-white/[0.08] transition-[background-color,transform] duration-200 active:scale-[0.97]"
                      >
                        <EnvelopeSimple size={17} className="shrink-0" />
                        <span>Gmail Web</span>
                      </a>
                      <a
                        href={buildMailtoLink(submittedResult)}
                        className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#09090B]/15 dark:border-white/15 bg-white/80 dark:bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-[#09090B] dark:text-white hover:bg-white dark:hover:bg-white/[0.08] transition-[background-color,transform] duration-200 active:scale-[0.97]"
                      >
                        <PaperPlaneTilt size={17} className="shrink-0" />
                        <span>Mail app</span>
                      </a>
                    </div>

                    <div className="border-t border-[#09090B]/[0.08] dark:border-white/[0.1] pt-5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSubmittedResult(null);
                          setMessage('');
                        }}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-full border border-[#09090B]/15 dark:border-white/15 px-5 py-2 text-xs font-semibold text-[#09090B] dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors duration-200 cursor-pointer"
                      >
                        <span>Send another inquiry</span>
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="composer-form"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25, ease: EASE_OUT }}
                    onSubmit={handleSubmit}
                    noValidate
                    className="space-y-6"
                  >
                    <BotProtectionFields
                      honeypot={honeypot}
                      onHoneypotChange={setHoneypot}
                      onBotTokenReady={setBotToken}
                    />

                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#09090B]/[0.08] dark:border-white/[0.08] pb-4">
                      <div>
                        <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
                          Step 02 · Direct Composer
                        </p>
                        <h3 className="mt-1 text-xl font-medium tracking-[-0.02em] text-[#09090B] dark:text-white">
                          Tell us about your classes
                        </h3>
                      </div>
                      <span className="text-xs font-mono-num text-[#52525B] dark:text-[#94A3B8]">
                        10-digit WhatsApp verified
                      </span>
                    </div>

                    {/* Input Row 1 */}
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-name"
                          className="block text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#52525B] dark:text-[#94A3B8]"
                        >
                          Full name *
                        </label>
                        <input
                          ref={nameInputRef}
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
                          className="w-full min-h-[46px] rounded-t-md border-b border-[#09090B]/20 dark:border-white/20 bg-black/[0.025] dark:bg-white/[0.035] px-3.5 py-2.5 text-sm text-[#09090B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#64748B] outline-none focus-visible:border-[#1D4ED8] dark:focus-visible:border-[#60A5FA] focus-visible:bg-black/[0.04] dark:focus-visible:bg-white/[0.06] transition-colors duration-200"
                        />
                        {formErrors.name && (
                          <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                            {formErrors.name}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="contact-phone"
                            className="block text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#52525B] dark:text-[#94A3B8]"
                          >
                            WhatsApp / Mobile *
                          </label>
                          <span
                            className={`text-[11px] font-mono-num font-semibold ${
                              phone.length === 10
                                ? 'text-[#16A34A] dark:text-[#4ADE80]'
                                : phone.length > 0
                                  ? 'text-[#D97706]'
                                  : 'text-[#71717A] dark:text-[#64748B]'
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
                          className="w-full min-h-[46px] rounded-t-md border-b border-[#09090B]/20 dark:border-white/20 bg-black/[0.025] dark:bg-white/[0.035] px-3.5 py-2.5 text-sm font-mono-num text-[#09090B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#64748B] outline-none focus-visible:border-[#1D4ED8] dark:focus-visible:border-[#60A5FA] focus-visible:bg-black/[0.04] dark:focus-visible:bg-white/[0.06] transition-colors duration-200"
                        />
                        {formErrors.phone && (
                          <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                            {formErrors.phone}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Input Row 2 */}
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="contact-email"
                          className="block text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#52525B] dark:text-[#94A3B8]"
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
                          className="w-full min-h-[46px] rounded-t-md border-b border-[#09090B]/20 dark:border-white/20 bg-black/[0.025] dark:bg-white/[0.035] px-3.5 py-2.5 text-sm text-[#09090B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#64748B] outline-none focus-visible:border-[#1D4ED8] dark:focus-visible:border-[#60A5FA] focus-visible:bg-black/[0.04] dark:focus-visible:bg-white/[0.06] transition-colors duration-200"
                        />
                        {formErrors.email && (
                          <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                            {formErrors.email}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="contact-institute"
                            className="block text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#52525B] dark:text-[#94A3B8]"
                          >
                            Coaching class name
                          </label>
                          <span className="text-[11px] text-[#71717A] dark:text-[#64748B]">Optional</span>
                        </div>
                        <input
                          id="contact-institute"
                          type="text"
                          value={instituteName}
                          onChange={(e) => setInstituteName(e.target.value)}
                          placeholder="Apex Coaching Classes"
                          className="w-full min-h-[46px] rounded-t-md border-b border-[#09090B]/20 dark:border-white/20 bg-black/[0.025] dark:bg-white/[0.035] px-3.5 py-2.5 text-sm text-[#09090B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#64748B] outline-none focus-visible:border-[#1D4ED8] dark:focus-visible:border-[#60A5FA] focus-visible:bg-black/[0.04] dark:focus-visible:bg-white/[0.06] transition-colors duration-200"
                        />
                      </div>
                    </div>

                    {/* Batch Focus Hardware Keys */}
                    <div className="space-y-2">
                      <span className="block text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#52525B] dark:text-[#94A3B8]">
                        Batch focus modules
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {SESSION_FORMATS.map((fmt) => {
                          const active = selectedFormats.includes(fmt);
                          return (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => toggleFormat(fmt)}
                              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-[background-color,border-color,color,transform] duration-200 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                                active
                                  ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8]/10 dark:bg-[#3B82F6]/20 text-[#1D4ED8] dark:text-[#93C5FD]'
                                  : 'border-[#09090B]/15 dark:border-white/15 text-[#52525B] dark:text-[#94A3B8] hover:text-[#09090B] dark:hover:text-white'
                              }`}
                            >
                              {active && <Check size={12} weight="bold" className="shrink-0" />}
                              <span>{fmt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Message Field */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="contact-message"
                        className="block text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#52525B] dark:text-[#94A3B8]"
                      >
                        Message *
                      </label>
                      <textarea
                        id="contact-message"
                        rows={4}
                        required
                        value={message}
                        onChange={(e) => {
                          setMessage(e.target.value);
                          if (formErrors.message && e.target.value.trim().length >= 8) {
                            setFormErrors((p) => ({ ...p, message: undefined }));
                          }
                        }}
                        placeholder={activePreset.placeholderHint}
                        aria-invalid={Boolean(formErrors.message)}
                        className="w-full rounded-t-md border-b border-[#09090B]/20 dark:border-white/20 bg-black/[0.025] dark:bg-white/[0.035] p-3.5 text-sm leading-relaxed text-[#09090B] dark:text-white placeholder:text-[#71717A] dark:placeholder:text-[#64748B] outline-none focus-visible:border-[#1D4ED8] dark:focus-visible:border-[#60A5FA] focus-visible:bg-black/[0.04] dark:focus-visible:bg-white/[0.06] transition-colors duration-200"
                      />
                      {formErrors.message && (
                        <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                          {formErrors.message}
                        </p>
                      )}
                    </div>

                    {/* Footer Security Note + Submit CTA */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#09090B]/[0.08] dark:border-white/[0.08] pt-5">
                      <span className="inline-flex items-center gap-2 text-xs text-[#52525B] dark:text-[#94A3B8]">
                        <ShieldCheck size={16} weight="fill" className="text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                        <span>Multi-tenant isolated inbox · Direct founder review</span>
                      </span>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-7 py-3 text-sm font-semibold text-white transition-[background-color,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
                      >
                        <PaperPlaneTilt size={16} weight="bold" className="shrink-0" />
                        <span>{submitting ? 'Dispatching inquiry...' : 'Send setup request'}</span>
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* SECTION 3 — Tagline Reveal & Live Operations Telemetry Strip (Hairline Divided, Zero Boxes) */}
        <TaglineRevealSection />

        <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-[#09090B]/[0.08] dark:border-white/[0.08] divide-y lg:divide-y-0 divide-x divide-[#09090B]/[0.08] dark:divide-white/[0.08] bg-white/50 dark:bg-white/[0.02]">
          <div className="p-6 sm:p-8 space-y-1.5">
            <span className="block text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
              UPI Fee Cut
            </span>
            <p className="text-2xl sm:text-3xl font-medium font-mono-num tracking-[-0.03em] text-[#09090B] dark:text-white">
              ₹0
            </p>
            <p className="text-xs text-[#52525B] dark:text-[#94A3B8]">100% settles to your bank account</p>
          </div>

          <div className="p-6 sm:p-8 space-y-1.5">
            <span className="block text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
              Monthly Tiers
            </span>
            <p className="text-2xl sm:text-3xl font-medium font-mono-num tracking-[-0.03em] text-[#09090B] dark:text-white">
              ₹0 · ₹999 · ₹2,999
            </p>
            <p className="text-xs text-[#52525B] dark:text-[#94A3B8]">20 · 200 · 200+ active students</p>
          </div>

          <div className="p-6 sm:p-8 space-y-1.5">
            <span className="block text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
              IST Response Window
            </span>
            <p className="text-2xl sm:text-3xl font-medium font-mono-num tracking-[-0.03em] text-[#09090B] dark:text-white flex items-center gap-2">
              <Clock size={22} className="text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
              <span>9 AM – 9 PM</span>
            </p>
            <p className="text-xs text-[#52525B] dark:text-[#94A3B8]">{deskState.etaText}</p>
          </div>

          <div className="p-6 sm:p-8 space-y-1.5">
            <span className="block text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
              Onboarding Turnaround
            </span>
            <p className="text-2xl sm:text-3xl font-medium font-mono-num tracking-[-0.03em] text-[#09090B] dark:text-white">
              Same Day
            </p>
            <p className="text-xs text-[#52525B] dark:text-[#94A3B8]">Live invite link & student PINs</p>
          </div>
        </div>

        {/* SECTION 4 — Architectural Onboarding Index (MotionSites Numbered Hairline List — NO 3 Identical Boxes) */}
        <section
          id="workflow"
          className="scroll-mt-24 border-t border-[#09090B]/[0.08] dark:border-white/[0.08] px-5 sm:px-8 lg:px-12 py-16 sm:py-24"
        >
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-4 space-y-3">
              <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
                Onboarding Protocol
              </p>
              <h2 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] leading-[1.1] text-[#09090B] dark:text-white">
                How every ticket moves to live classes.
              </h2>
            </div>

            <div className="lg:col-span-8 divide-y divide-[#09090B]/[0.08] dark:divide-white/[0.1] border-y border-[#09090B]/[0.08] dark:border-white/[0.1]">
              {ONBOARDING_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="group py-6 sm:py-7 flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-8"
                >
                  <span className="text-xs font-mono-num font-semibold tracking-[0.18em] text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 pt-1">
                    {item.step}
                  </span>
                  <div className="flex-1 space-y-1.5">
                    <h3 className="text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#09090B] dark:text-white flex items-center justify-between gap-4">
                      <span>{item.title}</span>
                      <ArrowRight
                        size={16}
                        className="text-[#71717A] group-hover:text-[#09090B] dark:group-hover:text-white transition-transform duration-200 group-hover:translate-x-1 shrink-0 hidden sm:block"
                      />
                    </h3>
                    <p className="text-sm sm:text-base leading-relaxed text-[#52525B] dark:text-[#94A3B8] max-w-[60ch]">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5 — Split Architectural FAQ + Quick Portal Access */}
        <section
          id="faq"
          className="scroll-mt-24 border-t border-[#09090B]/[0.08] dark:border-white/[0.08] px-5 sm:px-8 lg:px-12 py-16 sm:py-24 bg-white/40 dark:bg-white/[0.015]"
        >
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12">
            {/* Left Sticky Spec & Quick Tier Estimators */}
            <div className="lg:col-span-5 lg:sticky lg:top-24 self-start space-y-6">
              <div className="space-y-3">
                <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#52525B] dark:text-[#94A3B8]">
                  Answers & Pricing
                </p>
                <h2 className="text-3xl sm:text-4xl font-medium tracking-[-0.03em] leading-[1.1] text-[#09090B] dark:text-white">
                  Clear terms before you start.
                </h2>
                <p className="text-sm sm:text-base leading-relaxed text-[#52525B] dark:text-[#94A3B8] max-w-[40ch]">
                  Pick a tier to preload your setup console, or jump straight to your portal login.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {BATCH_SCALES.map((scale) => (
                  <button
                    key={scale.id}
                    type="button"
                    onClick={() => focusDispatchConsole(scale.id)}
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-full border border-[#09090B]/15 dark:border-white/15 bg-white/75 dark:bg-white/[0.04] px-4 py-2 text-xs font-mono-num font-medium text-[#09090B] dark:text-white hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] transition-[border-color,transform] duration-200 active:scale-[0.97] cursor-pointer"
                  >
                    <span>Estimate {scale.planLabel.replace(' tier', '')}</span>
                    <span className="text-[#52525B] dark:text-[#94A3B8]">{scale.priceLabel}</span>
                  </button>
                ))}
              </div>

              <div className="border-t border-[#09090B]/[0.08] dark:border-white/[0.08] pt-5 flex flex-wrap items-center gap-6">
                <Link
                  href="/login"
                  className="text-xs font-mono-num uppercase tracking-[0.12em] text-[#1D4ED8] dark:text-[#60A5FA] hover:underline py-1"
                >
                  Tutor & Parent Login →
                </Link>
                <Link
                  href="/student-login"
                  className="text-xs font-mono-num uppercase tracking-[0.12em] text-[#1D4ED8] dark:text-[#60A5FA] hover:underline py-1"
                >
                  Student PIN Login →
                </Link>
              </div>
            </div>

            {/* Right Hairline FAQ Accordion */}
            <div className="lg:col-span-7 divide-y divide-[#09090B]/[0.08] dark:divide-white/[0.1] border-y border-[#09090B]/[0.08] dark:border-white/[0.1]">
              {CONTACT_FAQS.map((item, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div key={item.q} className="py-1">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="w-full min-h-[56px] py-4 flex items-center justify-between gap-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                    >
                      <span className="text-base sm:text-lg font-medium tracking-[-0.015em] text-[#09090B] dark:text-white">
                        {item.q}
                      </span>
                      <CaretDown
                        size={18}
                        className={`shrink-0 text-[#52525B] dark:text-[#94A3B8] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          open ? 'rotate-180 text-[#1D4ED8] dark:text-[#60A5FA]' : ''
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div
                          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                          transition={{ duration: 0.2, ease: EASE_OUT }}
                          className="pb-5 pr-8"
                        >
                          <p className="text-sm sm:text-base leading-relaxed text-[#52525B] dark:text-[#94A3B8] max-w-[64ch]">
                            {item.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quiet Single-Line Architectural Footer */}
        <footer className="border-t border-[#09090B]/[0.08] dark:border-white/[0.1] px-5 sm:px-8 lg:px-12 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-[#09090B] dark:text-white">BatchFlow</span>
            <span className="text-[#52525B] dark:text-[#94A3B8]">
              Multi-tenant tuition & coaching operating system
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-[#52525B] dark:text-[#94A3B8]">
            <Link href="/" className="hover:text-[#09090B] dark:hover:text-white transition-colors duration-200 py-1">
              Home
            </Link>
            <Link href="/register" className="hover:text-[#09090B] dark:hover:text-white transition-colors duration-200 py-1">
              Tutor signup
            </Link>
            <Link href="/login" className="hover:text-[#09090B] dark:hover:text-white transition-colors duration-200 py-1">
              Login
            </Link>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-[#09090B] dark:hover:text-white transition-colors duration-200 cursor-pointer py-1"
            >
              Privacy policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-[#09090B] dark:hover:text-white transition-colors duration-200 cursor-pointer py-1"
            >
              Terms of use
            </button>
          </div>
        </footer>
      </main>

      {/* Privacy & Terms Accessible Overlay */}
      <AnimatePresence>
        {legalModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            onClick={() => setLegalModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={legalModal === 'privacy' ? 'Privacy policy' : 'Terms of use'}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl border border-[#09090B]/15 dark:border-white/15 bg-white dark:bg-[#0D111A] p-6 sm:p-7 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4 border-b border-[#09090B]/[0.08] dark:border-white/[0.1] pb-4">
                <h2 className="text-lg font-medium tracking-[-0.02em] text-[#09090B] dark:text-white">
                  {legalModal === 'privacy' ? 'Privacy summary' : 'Terms of service summary'}
                </h2>
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  className="min-h-[36px] rounded-full border border-[#09090B]/15 dark:border-white/15 px-3.5 py-1 text-xs font-medium text-[#52525B] dark:text-[#94A3B8] hover:text-[#09090B] dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#3F3F46] dark:text-[#CBD5E1]">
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
