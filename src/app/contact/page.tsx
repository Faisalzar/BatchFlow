'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CaretDown,
  Check,
  CheckCircle,
  Clock,
  Copy,
  CurrencyInr,
  EnvelopeSimple,
  Globe,
  Lightning,
  List,
  PaperPlaneTilt,
  Receipt,
  ShieldCheck,
  WhatsappLogo,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import ClickSpark from '@/components/ClickSpark';
import Counter from '@/components/Counter';
import Magnet from '@/components/Magnet';
import SpotlightCard from '@/components/SpotlightCard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { getLocalTimeHHMM, WORKSPACE_TIMEZONE } from '@/lib/attendance-eod';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';

const EASE_OUT: [number, number, number, number] = [0.16, 1, 0.3, 1];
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
  priceNumeric: number;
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
    priceNumeric: 0,
    summary: 'Independent tutors starting one batch with cash & UPI fees and parent notices',
  },
  {
    id: 'pro',
    shortLabel: '21–200',
    rangeLabel: '21–200 students',
    planLabel: 'Pro tier',
    priceLabel: '₹999 / month',
    priceNumeric: 999,
    summary: 'Growing classes running full fee reminders, homework photos, quizzes & report PDFs',
  },
  {
    id: 'institute',
    shortLabel: '200+',
    rangeLabel: '200+ students',
    planLabel: 'Institute tier',
    priceLabel: '₹2,999 / month',
    priceNumeric: 2999,
    summary: 'Large centers running staff permissions, QR door check in kiosks & onboarding',
  },
];

const SESSION_FORMATS = ['Morning batch', 'Evening batch', 'Weekly tests', 'Study materials'] as const;

const CAPABILITY_PARTNERS = [
  { name: 'Attendance', icon: CheckCircle },
  { name: '0% UPI Fees', icon: CurrencyInr },
  { name: 'Report PDFs', icon: Receipt },
  { name: 'Notes Vault', icon: BookOpen },
  { name: 'WhatsApp', icon: WhatsappLogo },
];

const ONBOARDING_STEPS = [
  {
    step: '01',
    icon: PaperPlaneTilt,
    tag: 'DISPATCH',
    title: 'Request lands directly on the founder desk',
    desc: 'Every submission receives a tracked reference ID and routes straight to zariwalafaisal@gmail.com and our Admin Inbox.',
  },
  {
    step: '02',
    icon: Clock,
    tag: 'CALIBRATE',
    title: 'Batch architecture tailored to your standards',
    desc: 'We verify standards from KG to Jr. College, Morning and Evening batch slots, register import format, and quota limits.',
  },
  {
    step: '03',
    icon: Lightning,
    tag: 'GO LIVE',
    title: 'Zero-commission workspace launches the same day',
    desc: 'Direct parent UPI QR receipts, 1-tap attendance, EOD automation, and parent WhatsApp notices operate cleanly.',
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

const AVATAR_DOTS = [
  { a: '#ff7a3d', b: '#ffb27a' },
  { a: '#6f4bd8', b: '#a98cff' },
  { a: '#1f9ea8', b: '#63d6df' },
  { a: '#d8434b', b: '#ff8a8f' },
];

const GHOST_BARS = [34, 52, 44, 70, 88];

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

export default function ContactPage() {
  const { ready, currentUser } = useClassora();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const prefersReducedMotion = useReducedMotion();

  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  // Hero video playback readiness
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);

  // Form & setup desk state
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
    const video = videoRef.current;
    if (!video) return;

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      video.pause();
      setVideoReady(true);
      return;
    }

    const playPromise = video.play();
    if (playPromise?.catch) playPromise.catch(() => {});
  }, []);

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
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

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

  // Warm Ember smoked glass (Dark) vs Warm Alabaster Paper (Light) card styling
  const cardSurfaceStyle = useMemo(
    () =>
      ({
        '--spotlight-card-surface': isDark ? 'rgba(34, 11, 4, 0.72)' : 'rgba(255, 255, 255, 0.92)',
        '--spotlight-card-border': isDark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(42, 11, 2, 0.11)',
        '--spotlight-card-shadow': isDark
          ? '0 26px 56px -24px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.10)'
          : '0 20px 44px -22px rgba(42, 11, 2, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
      }) as React.CSSProperties,
    [isDark]
  );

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
    <div className="relative min-h-screen overflow-x-clip bg-[#FCF7F3] dark:bg-[#120400] text-[#180600] dark:text-white transition-[background-color,color] duration-300">
      {/* Warm Ember Optical Cursor Reticle (Desktop fine pointer >=1024px) */}
      <StudioCursor isDark={isDark} />

      {/* SECTION 1 — Fluxora-Style Ember Hero Theater + Outlined Capsule Navbar */}
      <section className="flux-hero relative isolate min-h-[100svh] flex flex-col justify-between overflow-hidden text-white">
        {/* Background Video + Asymmetric Warm Ember Scrims + Hairline Structural Guides */}
        <div className="absolute inset-0 -z-10 pointer-events-none">
          <video
            ref={videoRef}
            className={`flux-hero__video w-full h-full object-cover object-[68%_center] ${
              videoReady ? 'is-ready' : ''
            }`}
            src="/hero-loop.mp4"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            onCanPlay={() => setVideoReady(true)}
          />
          <div aria-hidden="true" className="flux-hero__scrim absolute inset-0" />
          <div
            aria-hidden="true"
            className="hidden md:flex absolute inset-0 justify-between px-[30%] pointer-events-none"
          >
            <span className="w-px bg-white/[0.055]" />
            <span className="w-px bg-white/[0.055] ml-[14px]" />
            <span className="w-px bg-white/[0.055]" />
          </div>
        </div>

        {/* Transparent Header Over Hero (Logo Left | Outlined Chip Capsule Center | White CTA + Switch Right) */}
        <header className="relative z-30 flex items-center justify-between gap-4 px-5 sm:px-8 lg:px-12 pt-5 sm:pt-6">
          <Link
            href="/"
            aria-label="BatchFlow Home"
            data-cursor="cta"
            data-cursor-label="HOME"
            className="inline-flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F] rounded-xl"
          >
            <ClassoraLogo
              size="sm"
              subtitle="Tuition & Coaching OS"
              hideSubtitleOnMobile
              className="[&_div>span:first-child]:!text-white [&_div>span:first-child>span]:!text-[#FF8A1F] [&_div>span:nth-child(2)]:!text-white/65"
            />
          </Link>

          {/* Outlined Capsule Nav where each item carries its own soft frosted chip */}
          <nav
            aria-label="Contact sections"
            className="hidden lg:block p-[5px] border border-white/[0.14] rounded-xl bg-[#1C0A02]/38 backdrop-blur-md"
          >
            <ul className="flex items-center gap-[3px] m-0 p-0 list-none">
              <li>
                <Link
                  href="/"
                  data-cursor="cta"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-white/85 bg-white/[0.05] hover:bg-white/[0.14] hover:text-white transition-[background-color,color] duration-200"
                >
                  <ArrowLeft size={13} weight="bold" />
                  <span>Home</span>
                </Link>
              </li>
              <li>
                <a
                  href="#setup-desk"
                  data-cursor="cta"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-white/85 bg-white/[0.05] hover:bg-white/[0.14] hover:text-white transition-[background-color,color] duration-200"
                >
                  <span>Setup Desk</span>
                </a>
              </li>
              <li>
                <a
                  href="#workflow"
                  data-cursor="cta"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-white/85 bg-white/[0.05] hover:bg-white/[0.14] hover:text-white transition-[background-color,color] duration-200"
                >
                  <span>Workflow</span>
                </a>
              </li>
              <li>
                <a
                  href="#faq"
                  data-cursor="cta"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-white/85 bg-white/[0.05] hover:bg-white/[0.14] hover:text-white transition-[background-color,color] duration-200"
                >
                  <span>Answers</span>
                </a>
              </li>
            </ul>
          </nav>

          {/* Right: Theme Switch + White Pill CTA + Mobile Drawer Trigger */}
          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle />

            <ClickSpark
              className="!w-auto !h-auto hidden sm:inline-flex"
              sparkColor={['#FF8A1F', '#FF3D00', '#FFFFFF']}
              shape="star"
              sparkCount={7}
              sparkSize={8}
              sparkRadius={18}
            >
              <Link
                href={isAuthenticatedUser ? dashboardHref : '/register'}
                data-cursor="cta"
                data-cursor-label="START"
                className="flux-sweep inline-flex items-center gap-2 rounded-full min-h-[42px] px-5 py-2 text-[13.5px] font-semibold bg-white text-[#180600] hover:bg-[#FFF4EC] shadow-[0_10px_26px_rgba(0,0,0,0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
              >
                <span>{isAuthenticatedUser ? 'Open Portal' : 'Get Started'}</span>
              </Link>
            </ClickSpark>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden grid place-items-center w-11 h-11 rounded-[10px] border border-white/[0.16] bg-[#1C0A02]/45 backdrop-blur-md text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
            >
              {mobileMenuOpen ? <X size={19} weight="bold" /> : <List size={19} weight="bold" />}
            </button>
          </div>
        </header>

        {/* Mobile Ember Glass Navigation Sheet */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className="fixed inset-x-3 top-[74px] z-50 lg:hidden rounded-[18px] border border-white/[0.14] bg-[#120500]/95 backdrop-blur-2xl p-5 shadow-2xl"
            >
              <ul className="m-0 mb-4 p-0 list-none grid gap-1">
                <li>
                  <Link
                    href="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-white/90 hover:bg-white/[0.08]"
                  >
                    <span>Home</span>
                    <ArrowLeft size={16} />
                  </Link>
                </li>
                <li>
                  <a
                    href="#setup-desk"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-white/90 hover:bg-white/[0.08]"
                  >
                    <span>Setup Desk</span>
                    <ArrowRight size={16} />
                  </a>
                </li>
                <li>
                  <a
                    href="#workflow"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-white/90 hover:bg-white/[0.08]"
                  >
                    <span>Workflow</span>
                    <ArrowRight size={16} />
                  </a>
                </li>
                <li>
                  <a
                    href="#faq"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-white/90 hover:bg-white/[0.08]"
                  >
                    <span>Answers</span>
                    <ArrowRight size={16} />
                  </a>
                </li>
              </ul>

              <Link
                href={isAuthenticatedUser ? dashboardHref : '/register'}
                onClick={() => setMobileMenuOpen(false)}
                className="flux-btn-flame w-full justify-center"
              >
                <span>{isAuthenticatedUser ? 'Go to Portal' : 'Get Started Free'}</span>
                <span className="flux-btn-flame__dot" aria-hidden="true">
                  <ArrowRight size={15} weight="bold" />
                </span>
              </Link>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Center Hero Grid (Asymmetric Left Copy + Right Low-Opacity Atmospheric Ghost Telemetry) */}
        <div className="relative z-20 flex-1 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.58fr)] items-center gap-10 px-5 sm:px-8 lg:px-12 py-10 sm:py-12">
          <div className="max-w-[660px]">
            {/* Hairline Coordinate Note */}
            <p className="flux-anim-note flex items-center gap-2.5 pt-3.5 border-t border-white/[0.09] w-fit max-w-[340px] text-[11.5px] leading-[1.45] text-white/55">
              <Globe size={20} weight="light" className="shrink-0 text-white/65" />
              <span>
                {deskState.statusText}
                <br />
                Direct Indian Coaching Onboarding Desk
              </span>
            </p>

            {/* Three-Line Tight Display Headline + One-Word Instrument Serif Italic Gesture */}
            <h1 className="flux-anim-title mt-6 font-flux-display text-[clamp(2.7rem,6.1vw,5.7rem)] font-semibold leading-[0.92] tracking-[-0.035em] text-white drop-shadow-[0_6px_40px_rgba(0,0,0,0.45)]">
              Tuition Setup
              <br />
              Crafted for All
              <br />
              Real <em className="font-flux-italic tracking-[-0.005em] text-white">Teachers</em>
            </h1>

            <p className="flux-anim-sub mt-5 max-w-[44ch] text-[15.5px] leading-[1.6] text-white/75">
              Launch your zero-commission workspace, migrate paper or Excel registers, or scale past 200+ students with founder-direct onboarding.
            </p>

            {/* Primary Molten Flame Pill + Overlapping Gradient Dots Proof + Direct WhatsApp Pill */}
            <div className="flux-anim-cta mt-7 flex flex-wrap items-center gap-4 sm:gap-5">
              <Magnet padding={42} magnetStrength={5} maxOffset={6} tilt={3} scale={1.015}>
                <ClickSpark
                  className="!w-auto !h-auto inline-flex"
                  sparkColor={['#FF3D00', '#FF8A1F', '#FFF3E8']}
                  shape="star"
                  sparkCount={9}
                  sparkSize={10}
                  sparkRadius={22}
                  ring
                  glow={0.6}
                >
                  <button
                    type="button"
                    data-cursor="flame"
                    data-cursor-label="SETUP"
                    onClick={() => focusDispatchConsole()}
                    className="flux-btn-flame cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
                  >
                    <span>Configure Inquiry</span>
                    <span className="flux-btn-flame__dot" aria-hidden="true">
                      <ArrowRight size={15} weight="bold" />
                    </span>
                  </button>
                </ClickSpark>
              </Magnet>

              <a
                href={quickWhatsAppDirect}
                target="_blank"
                rel="noopener noreferrer"
                data-cursor="wa"
                data-cursor-label="WHATSAPP"
                className="flux-sweep min-h-[48px] inline-flex items-center gap-2 rounded-full border border-white/[0.18] bg-[#280D03]/55 backdrop-blur-md px-5 py-2.5 text-sm font-medium text-white hover:border-[#22C55E]/70 hover:bg-[#143018]/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]"
              >
                <WhatsappLogo size={18} weight="fill" className="text-[#4ADE80] shrink-0" />
                <span>{SUPPORT_PHONE_DISPLAY}</span>
              </a>

              <div className="flex items-center gap-2.5">
                <div className="flex" aria-hidden="true">
                  {AVATAR_DOTS.map((dot, idx) => (
                    <i
                      key={idx}
                      className="w-7 h-7 rounded-full border-2 border-[#160700]/85 first:ml-0 -ml-2"
                      style={{
                        background: `linear-gradient(140deg, ${dot.a}, ${dot.b})`,
                      }}
                    />
                  ))}
                </div>
                <span className="grid text-[10px] leading-[1.35] text-white/50">
                  <strong className="text-xs font-medium text-white/90">KG to 12th & JEE/NEET</strong>
                  Same-Day IST Support
                </span>
              </div>
            </div>

            {/* Twin Smoked-Ember Stat Cards (Exact Fluxora Asterisk + Hairline Rule Geometry) */}
            <ul className="flux-anim-stats flex flex-wrap gap-3.5 mt-8 p-0 list-none">
              <li
                data-cursor="card"
                className="relative grid content-between w-[205px] min-h-[126px] p-[18px] rounded-[16px] border border-white/[0.14] bg-[#381406]/[0.44] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.09)] flex-1 sm:flex-none"
              >
                <span aria-hidden="true" className="absolute top-3.5 right-4 text-[15px] text-white/45">
                  *
                </span>
                <span className="font-flux-display text-[clamp(1.7rem,2.4vw,2.25rem)] font-medium leading-none tracking-[-0.03em] text-white">
                  ₹0
                </span>
                <span className="text-[11.5px] text-white/55">UPI commission · 100% yours</span>
                <span aria-hidden="true" className="absolute right-4 bottom-[22px] w-3.5 h-px bg-white/30" />
              </li>

              <li
                data-cursor="card"
                className="relative grid content-between w-[205px] min-h-[126px] p-[18px] rounded-[16px] border border-white/[0.14] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] flex-1 sm:flex-none"
                style={{
                  background: 'linear-gradient(150deg, rgba(120, 30, 4, 0.54), rgba(48, 14, 2, 0.52))',
                }}
              >
                <span aria-hidden="true" className="absolute top-3.5 right-4 text-[15px] text-white/45">
                  *
                </span>
                <span className="font-flux-display text-[clamp(1.7rem,2.4vw,2.25rem)] font-medium leading-none tracking-[-0.03em] text-white">
                  Same Day
                </span>
                <span className="text-[11.5px] text-white/55">Invite link & student PINs</span>
                <span aria-hidden="true" className="absolute right-4 bottom-[22px] w-3.5 h-px bg-white/30" />
              </li>
            </ul>
          </div>

          {/* Right Atmospheric Low-Opacity Ghost Panel (>=1120px / xl) */}
          <aside className="hidden xl:block justify-self-end self-start mt-10 max-w-[325px] text-white/[0.28]" aria-hidden="true">
            <div className="flex items-end gap-[18px]">
              <div className="flex items-end gap-[5px] h-[74px]">
                {GHOST_BARS.map((pct, idx) => (
                  <span key={idx} className="w-[9px] rounded-t-[2px] bg-white/50" style={{ height: `${pct}%` }} />
                ))}
              </div>
              <p className="text-[11px] leading-[1.4]">
                <strong className="block font-flux-display text-[22px] font-semibold tracking-[-0.03em] text-white/55">
                  100%
                </strong>
                Direct Bank
                <br />
                Settlement
              </p>
            </div>
            <h2 className="mt-7 font-flux-display text-[22px] font-medium tracking-[-0.02em] text-white/40">
              Built for Indian Batches
            </h2>
            <p className="mt-2 text-[12.5px] leading-[1.6]">
              Morning and evening attendance rolls, UPI QR fee tracking, homework photo checks, and instant parent report cards.
            </p>
          </aside>
        </div>

        {/* Bottom Hero Band: Large Subtle Watermark + Capability Wordmark Row */}
        <div className="flux-anim-foot relative z-20 flex flex-col md:flex-row md:items-end justify-between gap-5 px-5 sm:px-8 lg:px-12 pb-6 sm:pb-7">
          <span
            aria-hidden="true"
            className="hidden sm:block font-flux-display text-[clamp(2.8rem,7.2vw,6.2rem)] font-bold leading-[0.8] tracking-[-0.05em] text-white/[0.055] select-none"
          >
            BATCHFLOW
          </span>

          <div className="md:text-right">
            <span className="block mb-3 text-[11.5px] text-white/45">Every coaching workflow ready</span>
            <ul className="flex flex-wrap items-center gap-4 sm:gap-7 m-0 p-0 list-none">
              {CAPABILITY_PARTNERS.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.name}
                    className="inline-flex items-center gap-1.5 text-[14px] sm:text-[15px] font-medium tracking-[-0.01em] text-white/85"
                  >
                    <Icon size={16} weight="regular" className="text-[#FF8A1F] shrink-0" />
                    <span>{item.name}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {/* SECTION 2 — Redesigned Ember Studio Setup Desk (Clean Horizontal Tier Strip + Balanced 5/7 Split) */}
      <section
        id="setup-desk"
        className="scroll-mt-10 relative z-20 mx-auto max-w-[1320px] px-4 sm:px-8 lg:px-12 py-14 sm:py-20 space-y-8"
      >
        {/* Top Row: Compact Section Header + 3 Sculpted Horizontal Capacity Cards (Removes Left Sidebar Bloat!) */}
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FF3D00] dark:text-[#FF8A1F]">
                Step 01 · Choose Student Strength
              </p>
              <h2 className="mt-1.5 font-flux-display text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#180600] dark:text-white">
                Calibrate your coaching <em className="font-flux-italic font-normal">capacity</em>
              </h2>
            </div>
            <span className="text-xs font-mono-num text-[#574137] dark:text-white/60">
              Free up to 20 · Pro ₹999 · Institute ₹2,999
            </span>
          </div>

          {/* 3 Horizontal Fluxora-Style Smoked Stat Selector Cards */}
          <div
            role="radiogroup"
            aria-label="Student batch size selector"
            className="grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            {BATCH_SCALES.map((scale) => {
              const selected = scale.id === selectedScaleId;
              return (
                <button
                  key={scale.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-cursor="detent"
                  onClick={() => setSelectedScaleId(scale.id)}
                  className={`flux-sweep relative text-left rounded-[18px] p-5 border transition-[border-color,background-color,box-shadow] duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F] ${
                    selected
                      ? isDark
                        ? 'border-[#FF8A1F] bg-[#381406]/80 shadow-[0_14px_34px_-12px_rgba(255,61,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]'
                        : 'border-[#FF3D00] bg-white shadow-[0_14px_34px_-12px_rgba(255,61,0,0.22)]'
                      : isDark
                        ? 'border-white/[0.12] bg-[#240B03]/65 hover:border-white/25'
                        : 'border-[#2A0B02]/[0.1] bg-white/85 hover:border-[#2A0B02]/25'
                  }`}
                >
                  {/* Top Molten Flame Indicator Line when Active */}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-5 top-0 h-[2px] rounded-full transition-opacity duration-200 ${
                      selected
                        ? 'opacity-100 bg-gradient-to-r from-[#FF3D00] to-[#FF8A1F]'
                        : 'opacity-0'
                    }`}
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#574137] dark:text-white/55">
                        {scale.planLabel}
                      </span>
                      <div className="mt-1 flex items-baseline gap-1 font-flux-display text-2xl font-semibold text-[#180600] dark:text-white">
                        <Counter
                          value={scale.priceNumeric}
                          prefix="₹"
                          locale="en-IN"
                          fontSize={24}
                          fontWeight={600}
                          textColor={isDark ? '#FFFFFF' : '#180600'}
                          tabular
                        />
                        <span className="text-xs font-normal text-[#574137] dark:text-white/55">/mo</span>
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`text-sm font-mono-num ${
                        selected ? 'text-[#FF3D00] dark:text-[#FF8A1F]' : 'text-[#574137]/45 dark:text-white/30'
                      }`}
                    >
                      *
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs font-mono-num font-semibold text-[#180600] dark:text-white/90">
                    {scale.rangeLabel}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#574137] dark:text-white/60">
                    {scale.summary}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Balanced 5 / 7 Split Setup Desk (Compact & Airy — Zero Bloat) */}
        <div className="grid gap-6 lg:grid-cols-12 items-stretch">
          {/* LEFT 5 COLS — Topic Selector Pills + Scope + Direct Channel Buttons */}
          <div className="lg:col-span-5 min-w-0 flex">
            <SpotlightCard
              theme={isDark ? 'dark' : 'light'}
              shape="beam"
              spotlightColor="#FF8A1F"
              intensity={isDark ? 0.22 : 0.14}
              spotlightSize={320}
              borderGlow={0.95}
              proximity={100}
              flare
              grain={0.03}
              style={cardSurfaceStyle}
              data-cursor="card"
              className="min-w-0 w-full !p-6 sm:!p-7 backdrop-blur-2xl flex flex-col justify-between gap-6"
            >
              <div className="space-y-5 min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#2A0B02]/[0.09] dark:border-white/[0.1] pb-4">
                  <div className="min-w-0">
                    <span className="text-[11px] font-mono-num uppercase tracking-[0.15em] text-[#FF3D00] dark:text-[#FF8A1F]">
                      Step 02 · Setup Track
                    </span>
                    <h3 className="mt-1 font-flux-display text-xl font-semibold tracking-[-0.02em] text-[#180600] dark:text-white">
                      {activePreset.topicValue}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/30 bg-[#16A34A]/10 px-2.5 py-1 text-[10.5px] font-mono-num text-[#15803D] dark:text-[#4ADE80] shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
                    <span>{deskState.isOpen ? 'IST Open' : 'Queued'}</span>
                  </span>
                </div>

                {/* Clean Horizontal Wrapping Topic Pills */}
                <div className="flex flex-wrap gap-2">
                  {TOPIC_PRESETS.map((preset) => {
                    const selected = preset.id === selectedPresetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-cursor="detent"
                        onClick={() => setSelectedPresetId(preset.id)}
                        className={`flux-sweep min-h-[38px] rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F] ${
                          selected
                            ? 'border-[#FF3D00] bg-gradient-to-r from-[#FF3D00]/15 to-[#FF8A1F]/15 text-[#B42B00] dark:text-[#FFB067] font-semibold'
                            : 'border-[#2A0B02]/12 dark:border-white/14 bg-black/[0.02] dark:bg-white/[0.04] text-[#574137] dark:text-white/70 hover:text-[#180600] dark:hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {/* Airy 3-Point Included Checklist (No Nested Box Clutter!) */}
                <div className="space-y-2.5 pt-1">
                  <p className="text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#574137] dark:text-white/50">
                    What happens on this track
                  </p>
                  <ul className="space-y-2.5">
                    {activePreset.checklist.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2.5 text-sm leading-relaxed text-[#3F2A21] dark:text-white/80"
                      >
                        <Check size={15} weight="bold" className="text-[#FF3D00] dark:text-[#FF8A1F] shrink-0 mt-1" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Direct Line Spec Rows */}
                <div className="border-t border-[#2A0B02]/[0.09] dark:border-white/[0.1] pt-4 space-y-2 text-xs font-mono-num">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#574137] dark:text-white/55">Founder inbox</span>
                    <div className="flex items-center gap-2 min-w-0 max-w-full">
                      <span className="text-[#180600] dark:text-white truncate">{SUPPORT_EMAIL}</span>
                      <button
                        type="button"
                        onClick={() => copyValue(SUPPORT_EMAIL, 'email', 'Founder email')}
                        aria-label="Copy founder email address"
                        className="min-h-[28px] px-2 inline-flex items-center gap-1 rounded-md border border-[#2A0B02]/15 dark:border-white/15 bg-white/80 dark:bg-white/[0.06] text-[#180600] dark:text-white cursor-pointer shrink-0 active:scale-95"
                      >
                        {copiedKey === 'email' ? (
                          <Check size={11} weight="bold" className="text-[#16A34A]" />
                        ) : (
                          <Copy size={11} />
                        )}
                        <span>{copiedKey === 'email' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#574137] dark:text-white/55">Selected tier</span>
                    <span className="text-[#180600] dark:text-white">
                      {activeScale.planLabel} · {activeScale.priceLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Paired Direct Channel Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#2A0B02]/[0.08] dark:border-white/[0.09]">
                <a
                  href={quickWhatsAppDirect}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-cursor="wa"
                  data-cursor-label="WHATSAPP"
                  className="flux-sweep min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold px-4 py-2.5 shadow-[0_10px_24px_-8px_rgba(22,163,74,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]"
                >
                  <WhatsappLogo size={16} weight="fill" className="shrink-0" />
                  <span>WhatsApp Desk</span>
                </a>

                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`[BatchFlow] ${activePreset.topicValue}`)}`}
                  data-cursor="cta"
                  className="flux-sweep min-h-[46px] inline-flex items-center justify-center gap-2 rounded-full border border-[#2A0B02]/15 dark:border-white/16 bg-white/80 dark:bg-white/[0.06] text-[#180600] dark:text-white hover:bg-white dark:hover:bg-white/[0.12] text-xs font-semibold px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
                >
                  <EnvelopeSimple size={16} className="shrink-0" />
                  <span>Email Desk</span>
                </a>
              </div>
            </SpotlightCard>
          </div>

          {/* RIGHT 7 COLS — Clean Warm Ember Direct Composer Card */}
          <div className="lg:col-span-7 min-w-0 flex">
            <SpotlightCard
              theme={isDark ? 'dark' : 'light'}
              shape="beam"
              spotlightColor="#FF8A1F"
              intensity={isDark ? 0.22 : 0.14}
              spotlightSize={360}
              borderGlow={0.95}
              proximity={100}
              flare
              grain={0.03}
              style={cardSurfaceStyle}
              data-cursor="card"
              className="min-w-0 w-full !p-6 sm:!p-7 backdrop-blur-2xl"
            >
              <AnimatePresence mode="wait">
                {submittedResult ? (
                  <motion.div
                    key="receipt-view"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                    transition={{ duration: 0.35, ease: EASE_OUT }}
                    className="space-y-6 h-full flex flex-col justify-between"
                  >
                    <div className="space-y-5">
                      <div className="flex items-start justify-between gap-4 border-b border-[#2A0B02]/[0.09] dark:border-white/[0.1] pb-5">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#16A34A]/35 bg-[#16A34A]/10 px-3 py-1 text-[10.5px] font-mono-num font-semibold uppercase tracking-[0.14em] text-[#15803D] dark:text-[#4ADE80]">
                              Ticket Confirmed · {submittedResult.ticketId}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyValue(submittedResult.ticketId, 'ticket', 'Ticket ID')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#2A0B02]/15 dark:border-white/15 text-[11px] font-mono-num text-[#574137] dark:text-white/75 cursor-pointer"
                            >
                              {copiedKey === 'ticket' ? <Check size={11} /> : <Copy size={11} />}
                              <span>{copiedKey === 'ticket' ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                          <h3 className="mt-3 font-flux-display text-2xl font-semibold tracking-[-0.025em] text-[#180600] dark:text-white">
                            {submittedResult.emailDelivered
                              ? `Sent straight to founder desk for ${submittedResult.name}`
                              : `Saved under ${submittedResult.topic} for ${submittedResult.name}`}
                          </h3>
                        </div>
                        <CheckCircle size={30} weight="fill" className="text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                      </div>

                      <p className="text-sm sm:text-base leading-relaxed text-[#3F2A21] dark:text-white/80 max-w-[60ch]">
                        {submittedResult.emailDelivered
                          ? `Delivered to ${submittedResult.recipientEmail}. Replies reach you at ${submittedResult.email} or +91 ${submittedResult.phone}.`
                          : `Ticket ${submittedResult.ticketId} is logged in Admin Inbox. You can also hand off this summary on WhatsApp or Gmail right below.`}
                      </p>

                      <div className="grid sm:grid-cols-3 gap-3">
                        <a
                          href={buildLiveWhatsAppLink(submittedResult)}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-cursor="wa"
                          className="flux-sweep min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full bg-[#16A34A] hover:bg-[#15803D] px-4 py-2.5 text-sm font-semibold text-white"
                        >
                          <WhatsappLogo size={17} weight="fill" className="shrink-0" />
                          <span>Send WhatsApp</span>
                        </a>
                        <a
                          href={buildGmailComposeLink(submittedResult)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flux-sweep min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full border border-[#2A0B02]/15 dark:border-white/16 bg-white/80 dark:bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#180600] dark:text-white"
                        >
                          <EnvelopeSimple size={17} className="shrink-0" />
                          <span>Gmail Web</span>
                        </a>
                        <a
                          href={buildMailtoLink(submittedResult)}
                          className="flux-sweep min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full border border-[#2A0B02]/15 dark:border-white/16 bg-white/80 dark:bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-[#180600] dark:text-white"
                        >
                          <PaperPlaneTilt size={17} className="shrink-0" />
                          <span>Mail app</span>
                        </a>
                      </div>
                    </div>

                    <div className="border-t border-[#2A0B02]/[0.09] dark:border-white/[0.1] pt-5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSubmittedResult(null);
                          setMessage('');
                        }}
                        className="min-h-[44px] inline-flex items-center gap-2 rounded-full border border-[#2A0B02]/15 dark:border-white/16 px-5 py-2 text-xs font-semibold text-[#180600] dark:text-white cursor-pointer"
                      >
                        Send another inquiry
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="composer-form"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.22, ease: EASE_OUT }}
                    onSubmit={handleSubmit}
                    noValidate
                    className="space-y-5"
                  >
                    <BotProtectionFields
                      honeypot={honeypot}
                      onHoneypotChange={setHoneypot}
                      onBotTokenReady={setBotToken}
                    />

                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#2A0B02]/[0.09] dark:border-white/[0.1] pb-4">
                      <div>
                        <span className="text-[11px] font-mono-num uppercase tracking-[0.15em] text-[#FF3D00] dark:text-[#FF8A1F]">
                          Step 03 · Direct Message
                        </span>
                        <h3 className="mt-1 font-flux-display text-xl font-semibold tracking-[-0.02em] text-[#180600] dark:text-white">
                          Send your setup <em className="font-flux-italic font-normal">note</em>
                        </h3>
                      </div>

                      <span className="rounded-full border border-[#16A34A]/30 bg-[#16A34A]/[0.08] px-2.5 py-1 text-[11px] font-mono-num text-[#15803D] dark:text-[#4ADE80]">
                        {emailConfigured === false ? 'Inbox routing ready' : '10-digit WhatsApp verified'}
                      </span>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 min-w-0">
                      <div className="min-w-0 space-y-1.5">
                        <label
                          htmlFor="contact-name"
                          className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#574137] dark:text-white/60"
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
                          className="w-full min-h-[46px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/85 dark:bg-[#140500]/80 px-3.5 py-2.5 text-sm text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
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
                            className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#574137] dark:text-white/60"
                          >
                            WhatsApp / Mobile *
                          </label>
                          <span
                            className={`text-[11px] font-mono-num font-semibold ${
                              phone.length === 10
                                ? 'text-[#16A34A] dark:text-[#4ADE80]'
                                : phone.length > 0
                                  ? 'text-[#D97706]'
                                  : 'text-[#8A7165] dark:text-white/40'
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
                          className="w-full min-h-[46px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/85 dark:bg-[#140500]/80 px-3.5 py-2.5 text-sm font-mono-num text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
                        />
                        {formErrors.phone && (
                          <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                            {formErrors.phone}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2 min-w-0">
                      <div className="min-w-0 space-y-1.5">
                        <label
                          htmlFor="contact-email"
                          className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#574137] dark:text-white/60"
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
                          className="w-full min-h-[46px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/85 dark:bg-[#140500]/80 px-3.5 py-2.5 text-sm text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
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
                            className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#574137] dark:text-white/60"
                          >
                            Coaching class name
                          </label>
                          <span className="text-[11px] text-[#8A7165] dark:text-white/40">Optional</span>
                        </div>
                        <input
                          id="contact-institute"
                          type="text"
                          value={instituteName}
                          onChange={(e) => setInstituteName(e.target.value)}
                          placeholder="Apex Coaching Classes"
                          className="w-full min-h-[46px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/85 dark:bg-[#140500]/80 px-3.5 py-2.5 text-sm text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#574137] dark:text-white/60">
                        Batch focus modules
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {SESSION_FORMATS.map((fmt) => {
                          const active = selectedFormats.includes(fmt);
                          return (
                            <button
                              key={fmt}
                              type="button"
                              data-cursor="detent"
                              onClick={() => toggleFormat(fmt)}
                              className={`flux-sweep min-h-[38px] inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F] ${
                                active
                                  ? 'border-[#FF3D00] dark:border-[#FF8A1F] bg-[#FF3D00]/12 dark:bg-[#FF8A1F]/18 text-[#B42B00] dark:text-[#FFB067]'
                                  : 'border-[#2A0B02]/12 dark:border-white/14 bg-white/65 dark:bg-white/[0.04] text-[#574137] dark:text-white/65 hover:text-[#180600] dark:hover:text-white'
                              }`}
                            >
                              {active && <Check size={12} weight="bold" className="shrink-0" />}
                              <span>{fmt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="contact-message"
                        className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#574137] dark:text-white/60"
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
                        placeholder={activePreset.placeholderHint}
                        aria-invalid={Boolean(formErrors.message)}
                        className="w-full rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/85 dark:bg-[#140500]/80 p-3.5 text-sm leading-relaxed text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
                      />
                      {formErrors.message && (
                        <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                          {formErrors.message}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#2A0B02]/[0.09] dark:border-white/[0.1] pt-4">
                      <span className="inline-flex items-center gap-2 text-xs text-[#574137] dark:text-white/65">
                        <ShieldCheck size={16} weight="fill" className="text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                        <span>Multi-tenant isolated inbox · Direct founder review</span>
                      </span>

                      <Magnet
                        wrapperClassName="w-full sm:w-auto max-w-full"
                        style={{ display: 'block' }}
                        padding={40}
                        magnetStrength={5}
                        maxOffset={5}
                        tilt={2.5}
                        scale={1.015}
                      >
                        <ClickSpark
                          className="!h-auto w-full sm:w-auto inline-flex"
                          sparkColor={['#FF3D00', '#FF8A1F', '#FFF3E8']}
                          shape="star"
                          sparkCount={9}
                          sparkSize={10}
                          sparkRadius={22}
                          ring
                          glow={0.6}
                        >
                          <button
                            type="submit"
                            disabled={submitting}
                            data-cursor="flame"
                            data-cursor-label="SEND"
                            className="flux-btn-flame w-full sm:w-auto justify-between sm:justify-center disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
                          >
                            <span>{submitting ? 'Dispatching inquiry...' : 'Send setup request'}</span>
                            <span className="flux-btn-flame__dot" aria-hidden="true">
                              <ArrowRight size={15} weight="bold" />
                            </span>
                          </button>
                        </ClickSpark>
                      </Magnet>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </SpotlightCard>
          </div>
        </div>
      </section>

      {/* SECTION 3 — Onboarding Protocol Cards (01 / 02 / 03 Ember Spotlight Grid) */}
      <section
        id="workflow"
        className="scroll-mt-10 border-t border-[#2A0B02]/[0.08] dark:border-white/[0.08] mx-auto max-w-[1320px] px-4 sm:px-8 lg:px-12 py-16 sm:py-20"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FF3D00] dark:text-[#FF8A1F]">
              Onboarding Protocol
            </p>
            <h2 className="mt-1.5 font-flux-display text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#180600] dark:text-white">
              How every ticket moves to <em className="font-flux-italic font-normal">live</em> classes.
            </h2>
          </div>
          <p className="text-xs font-mono-num uppercase tracking-[0.14em] text-[#574137] dark:text-white/55">
            01 Dispatch · 02 Calibrate · 03 Launch
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {ONBOARDING_STEPS.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.step}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.6, delay: idx * 0.09, ease: EASE_OUT }}
                className="flex min-w-0"
              >
                <SpotlightCard
                  theme={isDark ? 'dark' : 'light'}
                  shape="beam"
                  spotlightColor="#FF8A1F"
                  intensity={isDark ? 0.22 : 0.14}
                  borderGlow={0.9}
                  flare
                  grain={0.03}
                  style={cardSurfaceStyle}
                  data-cursor="card"
                  className="group min-w-0 w-full !p-6 sm:!p-7 backdrop-blur-2xl flex flex-col justify-between gap-6"
                >
                  <div className="space-y-5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="h-11 w-11 rounded-2xl grid place-items-center border border-[#FF3D00]/20 bg-[#FF3D00]/10 text-[#FF3D00] dark:text-[#FF8A1F]">
                        <Icon size={20} weight="duotone" />
                      </span>
                      <span className="font-mono-num text-xs font-semibold tracking-[0.16em] text-[#574137] dark:text-white/55">
                        {item.step} · {item.tag}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <h3 className="font-flux-display text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[#180600] dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-[#574137] dark:text-white/65">
                        {item.desc}
                      </p>
                    </div>
                  </div>

                  <div className="h-px w-full bg-[#2A0B02]/[0.08] dark:bg-white/[0.1] overflow-hidden">
                    <div className="h-full w-1/3 bg-gradient-to-r from-[#FF3D00] to-[#FF8A1F] transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-[200%]" />
                  </div>
                </SpotlightCard>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4 — Answers, Quick Tier Estimators & Portal Links */}
      <section
        id="faq"
        className="scroll-mt-10 border-t border-[#2A0B02]/[0.08] dark:border-white/[0.08] mx-auto max-w-[1320px] px-4 sm:px-8 lg:px-12 py-16 sm:py-20"
      >
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-8 self-start min-w-0">
            <SpotlightCard
              theme={isDark ? 'dark' : 'light'}
              shape="beam"
              spotlightColor="#FF8A1F"
              intensity={isDark ? 0.22 : 0.14}
              borderGlow={0.9}
              flare
              grain={0.03}
              style={cardSurfaceStyle}
              data-cursor="card"
              className="min-w-0 !p-6 sm:!p-7 backdrop-blur-2xl space-y-5"
            >
              <div className="space-y-2.5">
                <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FF3D00] dark:text-[#FF8A1F]">
                  Answers & Pricing
                </p>
                <h2 className="font-flux-display text-3xl font-semibold tracking-[-0.03em] leading-[1.1] text-[#180600] dark:text-white">
                  Clear terms before you <em className="font-flux-italic font-normal">start</em>.
                </h2>
                <p className="text-sm leading-relaxed text-[#574137] dark:text-white/65">
                  Preload a plan into your setup console or sign straight into your active class portal.
                </p>
              </div>

              <div className="space-y-2.5">
                {BATCH_SCALES.map((scale) => (
                  <button
                    key={scale.id}
                    type="button"
                    data-cursor="detent"
                    onClick={() => focusDispatchConsole(scale.id)}
                    className="flux-sweep group w-full min-h-[44px] flex items-center justify-between gap-3 rounded-2xl border border-[#2A0B02]/12 dark:border-white/14 bg-black/[0.02] dark:bg-white/[0.04] hover:border-[#FF8A1F] px-4 py-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
                  >
                    <span className="text-xs font-mono-num font-semibold text-[#180600] dark:text-white">
                      Estimate {scale.planLabel.replace(' tier', '')} ({scale.shortLabel})
                    </span>
                    <span className="inline-flex items-center gap-2 text-xs font-mono-num text-[#FF3D00] dark:text-[#FF8A1F]">
                      <span>{scale.priceLabel}</span>
                      <ArrowRight size={13} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                  </button>
                ))}
              </div>

              <div className="border-t border-[#2A0B02]/[0.08] dark:border-white/[0.1] pt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Link
                  href="/login"
                  data-cursor="cta"
                  className="flux-sweep min-h-[44px] inline-flex items-center justify-between gap-2 rounded-xl border border-[#2A0B02]/12 dark:border-white/14 bg-black/[0.02] dark:bg-white/[0.04] px-3.5 py-2 text-xs font-mono-num font-semibold text-[#180600] dark:text-white hover:border-[#FF8A1F]"
                >
                  <span>Tutor / Parent</span>
                  <ArrowRight size={13} />
                </Link>
                <Link
                  href="/student-login"
                  data-cursor="cta"
                  className="flux-sweep min-h-[44px] inline-flex items-center justify-between gap-2 rounded-xl border border-[#2A0B02]/12 dark:border-white/14 bg-black/[0.02] dark:bg-white/[0.04] px-3.5 py-2 text-xs font-mono-num font-semibold text-[#180600] dark:text-white hover:border-[#FF8A1F]"
                >
                  <span>Student PIN</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            </SpotlightCard>
          </div>

          <div className="lg:col-span-7 min-w-0 space-y-3.5">
            {CONTACT_FAQS.map((item, idx) => {
              const open = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  data-cursor="card"
                  className={`rounded-2xl border backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-200 ${
                    open
                      ? isDark
                        ? 'border-[#FF8A1F]/55 bg-[#280D03]/85 shadow-[0_14px_34px_-16px_rgba(255,61,0,0.35)]'
                        : 'border-[#FF3D00]/45 bg-white shadow-[0_14px_34px_-16px_rgba(255,61,0,0.16)]'
                      : isDark
                        ? 'border-white/[0.11] bg-[#1E0902]/70 hover:border-white/22'
                        : 'border-[#2A0B02]/[0.1] bg-white/85 hover:border-[#2A0B02]/22'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenFaqIdx(open ? null : idx)}
                    className="w-full min-h-[58px] px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F] rounded-2xl"
                  >
                    <span className="font-flux-display text-base sm:text-lg font-medium tracking-[-0.015em] text-[#180600] dark:text-white">
                      {item.q}
                    </span>
                    <span
                      className={`h-8 w-8 rounded-full grid place-items-center shrink-0 border transition-colors duration-200 ${
                        open
                          ? 'border-[#FF3D00]/40 bg-[#FF3D00]/10 text-[#FF3D00] dark:border-[#FF8A1F]/40 dark:bg-[#FF8A1F]/15 dark:text-[#FF8A1F]'
                          : 'border-[#2A0B02]/12 dark:border-white/14 text-[#574137] dark:text-white/60'
                      }`}
                    >
                      <CaretDown
                        size={15}
                        className={`transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          open ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div
                        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                        transition={{ duration: 0.22, ease: EASE_OUT }}
                        className="px-5 sm:px-6 pb-5"
                      >
                        <p className="text-sm sm:text-base leading-relaxed text-[#574137] dark:text-white/70 max-w-[64ch] border-t border-[#2A0B02]/[0.08] dark:border-white/[0.08] pt-3.5">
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

      {/* Quiet Single-Line Footer */}
      <footer className="border-t border-[#2A0B02]/[0.08] dark:border-white/[0.09] mx-auto max-w-[1320px] px-5 sm:px-8 lg:px-12 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-flux-display font-semibold text-[#180600] dark:text-white">BatchFlow</span>
          <span className="text-[#574137] dark:text-white/55">Multi-tenant tuition & coaching operating system</span>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-[#574137] dark:text-white/60">
          <Link href="/" className="hover:text-[#180600] dark:hover:text-white transition-colors duration-200 py-1">
            Home
          </Link>
          <Link href="/register" className="hover:text-[#180600] dark:hover:text-white transition-colors duration-200 py-1">
            Tutor signup
          </Link>
          <Link href="/login" className="hover:text-[#180600] dark:hover:text-white transition-colors duration-200 py-1">
            Login
          </Link>
          <button
            type="button"
            onClick={() => setLegalModal('privacy')}
            className="hover:text-[#180600] dark:hover:text-white transition-colors duration-200 cursor-pointer py-1"
          >
            Privacy policy
          </button>
          <button
            type="button"
            onClick={() => setLegalModal('terms')}
            className="hover:text-[#180600] dark:hover:text-white transition-colors duration-200 cursor-pointer py-1"
          >
            Terms of use
          </button>
        </div>
      </footer>

      {/* Accessible Privacy / Terms Overlay */}
      <AnimatePresence>
        {legalModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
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
              transition={{ duration: 0.22, ease: EASE_OUT }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl border border-[#2A0B02]/15 dark:border-white/15 bg-white dark:bg-[#1E0802] p-6 sm:p-7 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4 border-b border-[#2A0B02]/[0.08] dark:border-white/[0.1] pb-4">
                <h2 className="font-flux-display text-lg font-semibold tracking-[-0.02em] text-[#180600] dark:text-white">
                  {legalModal === 'privacy' ? 'Privacy summary' : 'Terms of service summary'}
                </h2>
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  className="min-h-[36px] rounded-full border border-[#2A0B02]/15 dark:border-white/15 px-3.5 py-1 text-xs font-medium text-[#574137] dark:text-white/70 hover:text-[#180600] dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#3F2A21] dark:text-white/80">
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
