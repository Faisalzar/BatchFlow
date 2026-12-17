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
  PaperPlaneTilt,
  ShieldCheck,
  Users,
  WhatsappLogo,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { getLocalTimeHHMM, WORKSPACE_TIMEZONE } from '@/lib/attendance-eod';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const SUPPORT_EMAIL = 'zariwalafaisal@gmail.com';
const SUPPORT_WHATSAPP_DIGITS = '918879606491';
const SUPPORT_PHONE_DISPLAY = '+91 88796 06491';

/**
 * Reusable named typography tokens from the project design scale.
 */
const TEXT_STYLE = {
  heading1: 'text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-[-0.025em] leading-[1.06]',
  heading3: 'text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-[-0.02em] leading-[1.15]',
  heading5: 'text-xl sm:text-2xl font-semibold tracking-[-0.015em] leading-[1.3]',
  title2: 'text-lg font-medium leading-[1.55]',
  title3: 'text-base font-medium leading-6',
  title4: 'text-sm font-medium leading-5',
  body3: 'text-base font-normal leading-6',
  body5: 'text-sm font-medium leading-5',
  body6: 'text-sm font-normal leading-5',
  buttonMd: 'text-base font-semibold leading-6',
  buttonSm: 'text-sm font-semibold leading-5',
  caption4: 'text-xs font-medium leading-4',
  caption5: 'text-xs font-normal leading-4',
} as const;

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
  rangeLabel: string;
  planLabel: string;
  priceLabel: string;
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
    rangeLabel: 'Up to 20 students',
    planLabel: 'Free tier',
    priceLabel: '₹0 / month',
    summary: 'Independent tutors running one batch with attendance, cash and UPI fees, and parent updates',
  },
  {
    id: 'pro',
    rangeLabel: '21 to 200 students',
    planLabel: 'Pro tier',
    priceLabel: '₹999 / month',
    summary: 'Growing classes using full fee reminders, homework photos, timed quizzes, and branded report PDFs',
  },
  {
    id: 'institute',
    rangeLabel: '200 plus students',
    planLabel: 'Institute tier',
    priceLabel: '₹2,999 / month',
    summary: 'Large centers running staff permissions, QR door check in kiosks, and custom onboarding',
  },
];

const SESSION_FORMATS = ['Morning batch', 'Evening batch', 'Weekly tests', 'Study materials'] as const;

const ONBOARDING_STEPS = [
  {
    step: '01',
    title: 'Request lands on the founder desk',
    desc: 'Every message receives a reference ticket and routes straight to zariwalafaisal@gmail.com and our Admin Inbox.',
  },
  {
    step: '02',
    title: 'Batch structure reviewed by a person',
    desc: 'We verify your standards, batch timings, student migration format, and recommended tier capacity.',
  },
  {
    step: '03',
    title: 'Workspace goes live the same day',
    desc: 'Direct zero commission UPI QR fee collection, attendance rolls, and WhatsApp notices run immediately.',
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
      statusText: 'Desk hours · 9:00 AM to 9:00 PM IST',
      etaText: 'Same day response on WhatsApp and email',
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

function Hairline() {
  return <div aria-hidden="true" className="h-px w-full bg-[#E4E4E7] dark:bg-[#313131]" />;
}

/**
 * Scroll-driven tagline reveal (IntersectionObserver, word-by-word base curve, reduced-motion safe).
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

    const triggerWordCascade = () => {
      if (hasTriggered) return;
      hasTriggered = true;
      TAGLINE_WORDS.forEach((_, idx) => {
        const id = window.setTimeout(() => {
          setRevealedCount((prev) => Math.max(prev, idx + 1));
        }, idx * 45);
        timerIds.push(id);
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          triggerWordCascade();
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
      timerIds.forEach((id) => window.clearTimeout(id));
    };
  }, [prefersReducedMotion]);

  return (
    <section ref={sectionRef} className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="max-w-[680px]">
          <p className={`${TEXT_STYLE.heading3} text-balance`}>
            {TAGLINE_WORDS.map((word, idx) => {
              const active = prefersReducedMotion || idx < revealedCount;
              return (
                <span
                  key={`${word}-${idx}`}
                  className={`inline-block mr-[0.28em] transition-opacity duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active
                      ? 'opacity-100 text-[#09090B] dark:text-[#FFFFFF]'
                      : 'opacity-30 text-[#09090B] dark:text-[#FFFFFF]'
                  }`}
                >
                  {word}
                </span>
              );
            })}
          </p>
        </div>
      </div>
    </section>
  );
}

export default function ContactPage() {
  const { ready, currentUser } = useClassora();
  const prefersReducedMotion = useReducedMotion();
  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  // Form & setup workbench state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [instituteName, setInstituteName] = useState('');
  const [message, setMessage] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('launch');
  const [selectedScaleId, setSelectedScaleId] = useState<BatchScaleOption['id']>('pro');
  const [selectedFormats, setSelectedFormats] = useState<string[]>(['Morning batch', 'Evening batch']);

  // UI & transport state
  const [submitting, setSubmitting] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [submittedResult, setSubmittedResult] = useState<SubmittedContactResult | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [copiedKey, setCopiedKey] = useState<'email' | 'slip' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [istTimeHHMM, setIstTimeHHMM] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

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

  const formattedDispatchPreview = useMemo(() => {
    const lines = [
      'BatchFlow Onboarding and Support Request',
      `Topic: ${activePreset.topicValue}`,
      `Batch Scale: ${activeScale.rangeLabel} (${activeScale.planLabel})`,
      selectedFormats.length > 0 ? `Focus: ${selectedFormats.join(', ')}` : null,
      name.trim() ? `From: ${name.trim()}` : null,
      instituteName.trim() ? `Class: ${instituteName.trim()}` : null,
      phone ? `WhatsApp: +91 ${phone}` : null,
      email.trim() ? `Email: ${email.trim()}` : null,
      '',
      message.trim() || 'Write your setup question in the composer to prepare this summary.',
    ].filter((line) => line !== null);
    return lines.join('\n');
  }, [activePreset.topicValue, activeScale, selectedFormats, name, instituteName, phone, email, message]);

  const copyText = async (key: 'email' | 'slip', text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`${label} copied`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      toast.info(text);
    }
  };

  const focusSetupComposer = () => {
    const el = document.getElementById('setup-workbench');
    if (el) el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    const nameInput = document.getElementById('contact-name') as HTMLInputElement | null;
    if (nameInput) {
      window.setTimeout(() => nameInput.focus(), 250);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Full name is required to dispatch your inquiry.');
      return;
    }
    const phoneErr = getMobilePhoneError(phone, {
      required: true,
      label: 'WhatsApp or mobile number',
    });
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Enter a valid email address so our team can reply.');
      return;
    }
    if (message.trim().length < 8) {
      toast.error('Add at least 8 characters describing your batch or question.');
      return;
    }

    const enrichedMessage = [
      message.trim(),
      '',
      `Selected batch size: ${activeScale.rangeLabel} (${activeScale.planLabel})`,
      selectedFormats.length > 0 ? `Setup priorities: ${selectedFormats.join(', ')}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: sanitizePhoneInput(phone),
          email: email.trim(),
          topic: activePreset.topicValue,
          instituteName: instituteName.trim(),
          message: enrichedMessage,
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        ticketId?: string;
        emailDelivered?: boolean;
        savedToDb?: boolean;
        recipientEmail?: string;
      } | null;

      if (!res.ok || !data?.ok || !data.ticketId) {
        toast.error(data?.error || 'Could not dispatch message. Verify fields or try WhatsApp.');
        setSubmitting(false);
        return;
      }

      const nextResult: SubmittedContactResult = {
        ticketId: data.ticketId,
        name: name.trim(),
        phone: sanitizePhoneInput(phone),
        email: email.trim(),
        topic: activePreset.topicValue,
        instituteName: instituteName.trim(),
        message: enrichedMessage,
        emailDelivered: Boolean(data.emailDelivered),
        savedToDb: Boolean(data.savedToDb),
        recipientEmail: data.recipientEmail || SUPPORT_EMAIL,
      };

      setSubmittedResult(nextResult);

      if (nextResult.emailDelivered) {
        toast.success(`Inquiry dispatched to ${nextResult.recipientEmail} (${nextResult.ticketId})`);
      } else if (nextResult.savedToDb) {
        toast.success(`Inquiry saved to Admin Inbox (${nextResult.ticketId})`);
      } else {
        toast.info(`Reference ${nextResult.ticketId} prepared for direct WhatsApp or Gmail dispatch`);
      }
    } catch {
      toast.error('Network request failed. Check your connection or open WhatsApp directly.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildLiveWhatsAppLink = (ticket?: SubmittedContactResult) => {
    const body = ticket
      ? [
          `BatchFlow Setup Request (${ticket.ticketId})`,
          `Name: ${ticket.name}`,
          `WhatsApp: +91 ${ticket.phone}`,
          `Email: ${ticket.email}`,
          `Topic: ${ticket.topic}`,
          ticket.instituteName ? `Institute: ${ticket.instituteName}` : null,
          `Message: ${ticket.message}`,
        ]
          .filter(Boolean)
          .join('\n')
      : formattedDispatchPreview;
    return `https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(body)}`;
  };

  const buildGmailComposeLink = (ticket?: SubmittedContactResult) => {
    const subject = ticket
      ? `[${ticket.ticketId}] ${ticket.topic} — ${ticket.name}`
      : `${activePreset.topicValue} (${activeScale.rangeLabel})`;
    const body = ticket
      ? [
          `Name: ${ticket.name}`,
          `WhatsApp: +91 ${ticket.phone}`,
          `Reply email: ${ticket.email}`,
          ticket.instituteName ? `Class name: ${ticket.instituteName}` : null,
          '',
          'Message:',
          ticket.message,
        ]
          .filter((line) => line !== null)
          .join('\n')
      : formattedDispatchPreview;
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      SUPPORT_EMAIL
    )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const buildMailtoLink = (ticket?: SubmittedContactResult) => {
    const subject = ticket
      ? `[${ticket.ticketId}] ${ticket.topic} — ${ticket.name}`
      : `${activePreset.topicValue} — BatchFlow Inquiry`;
    const body = ticket
      ? `Name: ${ticket.name}\nPhone: +91 ${ticket.phone}\nEmail: ${ticket.email}${
          ticket.instituteName ? `\nInstitute: ${ticket.instituteName}` : ''
        }\n\n${ticket.message}`
      : formattedDispatchPreview;
    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
      body
    )}`;
  };

  const navMobileLinks = [
    { label: 'Home', href: '/' },
    { label: 'Setup desk', href: '#setup-workbench' },
    { label: 'How it works', href: '#how-onboarding-works' },
    { label: 'Questions', href: '#contact-faq' },
    { label: 'Tutor and parent login', href: '/login' },
    { label: 'Student PIN portal', href: '/student-login' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] dark:bg-[#000000] text-[#09090B] dark:text-[#FFFFFF]">
      {/* Accessibility Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-[#1D4ED8] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      {/* Floating Glass Translucent Navigation Bar (B7 + Nested Radius: rounded-2xl / p-2 -> rounded-lg) */}
      <div className="sticky top-0 z-40 pt-4 px-3 sm:px-6 pointer-events-none">
        <header className="pointer-events-auto mx-auto flex max-w-5xl items-center justify-between gap-2 rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white/80 dark:bg-[#181818]/85 backdrop-blur-xl p-2">
          <div className="flex items-center gap-4 shrink-0">
            <Link
              href="/"
              className="shrink-0 rounded-lg py-1 sm:px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <ClassoraLogo size="sm" subtitle="Tuition & Coaching OS" hideSubtitleOnMobile />
            </Link>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
              <Link
                href="/"
                className={`${TEXT_STYLE.title4} rounded-lg px-3 py-2 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
              >
                Home
              </Link>
              <a
                href="#setup-workbench"
                className={`${TEXT_STYLE.title4} rounded-lg px-3 py-2 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
              >
                Setup desk
              </a>
              <a
                href="#contact-faq"
                className={`${TEXT_STYLE.title4} rounded-lg px-3 py-2 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
              >
                Questions
              </a>
              <span
                aria-current="page"
                className={`${TEXT_STYLE.title4} rounded-lg px-3 py-2 bg-[#F4F4F5] dark:bg-[#272727] text-[#09090B] dark:text-[#FFFFFF]`}
              >
                Contact
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle className="origin-right scale-90 sm:scale-100" />
            {!isAuthenticatedUser && (
              <Link
                href="/login"
                className={`${TEXT_STYLE.title4} hidden sm:inline-flex items-center rounded-lg px-3 py-2 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
              >
                Log in
              </Link>
            )}
            <Link
              href={isAuthenticatedUser ? dashboardHref : '/register'}
              className="text-xs sm:text-sm font-semibold leading-5 inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-2 sm:px-3 py-1 sm:py-2 text-white transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2"
            >
              <span>{isAuthenticatedUser ? 'Dashboard' : 'Start free'}</span>
              <ArrowRight size={16} weight="regular" className="hidden sm:inline" />
            </Link>

            {/* Animated Two-Line Menu Toggle (B7) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] text-[#09090B] dark:text-[#FFFFFF] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
            >
              <span
                aria-hidden="true"
                className={`absolute h-[1.5px] w-4 bg-current transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  mobileMenuOpen ? 'rotate-45 translate-y-0' : '-translate-y-1'
                }`}
              />
              <span
                aria-hidden="true"
                className={`absolute h-[1.5px] w-4 bg-current transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  mobileMenuOpen ? '-rotate-45 translate-y-0' : 'translate-y-1'
                }`}
              />
            </button>
          </div>
        </header>
      </div>

      {/* Full-Height Mobile Navigation Panel (B7 staggered entrance capped <=400ms) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.15 : 0.3, ease: EASE_OUT }}
            className="md:hidden fixed inset-0 z-30 bg-[#FAFAFA]/95 dark:bg-[#000000]/95 backdrop-blur-2xl pt-24 px-6 pb-8 flex flex-col justify-between"
          >
            <nav aria-label="Mobile navigation" className="flex flex-col gap-3">
              {navMobileLinks.map((item, idx) => {
                const delaySec = Math.min(idx * 0.06, 0.36);
                const sharedClass = `${TEXT_STYLE.heading5} flex items-center justify-between rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] px-4 py-4 text-[#09090B] dark:text-[#FFFFFF] transition-colors duration-300 active:scale-[0.98]`;
                const inner = (
                  <>
                    <span>{item.label}</span>
                    <ArrowRight size={16} weight="regular" className="text-[#52525B] dark:text-[#A1A1AA]" />
                  </>
                );
                return (
                  <motion.div
                    key={item.href}
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: prefersReducedMotion ? 0 : delaySec, ease: EASE_OUT }}
                  >
                    {item.href.startsWith('#') ? (
                      <a
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={sharedClass}
                      >
                        {inner}
                      </a>
                    ) : (
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={sharedClass}
                      >
                        {inner}
                      </Link>
                    )}
                  </motion.div>
                );
              })}
            </nav>

            <div className="space-y-3">
              <p className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>
                Direct setup hours: 9:00 AM to 9:00 PM IST · {SUPPORT_PHONE_DISPLAY}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main id="main-content" className="flex-1 w-full">
        {/* Hero Section (A2 Above the Fold + B5 Hero Heading Gradient + 680px cap) */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-12 sm:pb-12">
          <div className="grid gap-8 lg:grid-cols-12 items-end">
            <div className="lg:col-span-7 space-y-4">
              <Link
                href="/"
                className={`${TEXT_STYLE.caption4} inline-flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded`}
              >
                <ArrowLeft size={16} weight="regular" />
                <span>Back to home</span>
              </Link>

              <h1
                className={`${TEXT_STYLE.heading1} max-w-[680px] text-balance bg-gradient-to-r from-[#000000] to-[#666666] dark:from-[#FFFFFF] dark:to-[#9B9B9B] bg-clip-text text-transparent`}
              >
                Coaching onboarding
                <br />
                built around your batches
              </h1>

              <p className={`${TEXT_STYLE.title2} max-w-[680px] text-pretty text-[#52525B] dark:text-[#A1A1AA]`}>
                Launch Morning and Evening batches, zero commission UPI fee receipts, and parent portal access directly with our founder desk.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={focusSetupComposer}
                  className={`${TEXT_STYLE.buttonMd} inline-flex items-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-2 text-white transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2`}
                >
                  <span>Request class setup</span>
                  <ArrowRight size={16} weight="regular" />
                </button>

                <span className={`${TEXT_STYLE.caption4} text-[#52525B] dark:text-[#A1A1AA] font-mono-num`}>
                  Replies 9:00 AM to 9:00 PM IST · {SUPPORT_PHONE_DISPLAY}
                </span>
              </div>
            </div>

            {/* Proof & Direct Desk Card (rounded-2xl p-4 -> inner rounded-lg = 16 - 8/8 clean) */}
            <div className="lg:col-span-5 rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`${TEXT_STYLE.caption4} inline-flex items-center gap-2 font-mono-num text-[#09090B] dark:text-[#FFFFFF]`}>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      deskState.isOpen ? 'bg-[#16A34A] dark:bg-[#4CC38A]' : 'bg-[#D97706]'
                    }`}
                  />
                  {deskState.statusText}
                </span>
                <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>
                  {deskState.etaText}
                </span>
              </div>

              <Hairline />

              <div className="grid grid-cols-1 gap-2">
                <a
                  href={`https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(
                    'Hello BatchFlow Support, I would like guidance launching my coaching workspace.'
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${TEXT_STYLE.caption4} flex items-center justify-between gap-2 rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                >
                  <span className="flex items-center gap-2">
                    <WhatsappLogo size={16} weight="regular" className="text-[#16A34A] dark:text-[#4CC38A] shrink-0" />
                    <span className="font-mono-num">{SUPPORT_PHONE_DISPLAY}</span>
                  </span>
                  <span className={`${TEXT_STYLE.caption5} inline-flex items-center gap-1 text-[#52525B] dark:text-[#A1A1AA]`}>
                    <span>Open WhatsApp</span>
                    <ArrowRight size={14} weight="regular" />
                  </span>
                </a>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 min-w-0">
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=BatchFlow%20Setup%20Inquiry`}
                    className={`${TEXT_STYLE.caption4} flex items-center gap-2 min-w-0 text-[#09090B] dark:text-[#FFFFFF] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded`}
                  >
                    <EnvelopeSimple size={16} weight="regular" className="text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
                    <span className="font-mono-num truncate">{SUPPORT_EMAIL}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyText('email', SUPPORT_EMAIL, 'Email address')}
                    aria-label="Copy support email"
                    className={`${TEXT_STYLE.caption4} inline-flex shrink-0 items-center gap-1 rounded border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] px-2 py-1 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300 active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                  >
                    {copiedKey === 'email' ? (
                      <Check size={14} weight="regular" className="text-[#16A34A] dark:text-[#4CC38A]" />
                    ) : (
                      <Copy size={14} weight="regular" />
                    )}
                    <span>{copiedKey === 'email' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Primary Product Hero Visual: Interactive Setup Workbench + Live Coaching Dossier */}
        <section
          id="setup-workbench"
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-12 scroll-mt-24"
        >
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            {/* Left 7 Columns — Studio Composer (rounded-3xl p-4 sm:p-6) */}
            <div
              id="contact-form"
              className="lg:col-span-7 rounded-3xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] p-4 sm:p-6 scroll-mt-24"
            >
              <AnimatePresence mode="wait">
                {submittedResult ? (
                  <motion.div
                    key="submitted-panel"
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
                    transition={{ duration: 0.4, ease: EASE_OUT }}
                    className="space-y-6"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <p className={`${TEXT_STYLE.caption4} font-mono-num text-[#52525B] dark:text-[#A1A1AA]`}>
                          Reference {submittedResult.ticketId}
                        </p>
                        <h2 className={`${TEXT_STYLE.heading5} text-[#09090B] dark:text-[#FFFFFF]`}>
                          {submittedResult.emailDelivered
                            ? `Request dispatched for ${submittedResult.name}`
                            : submittedResult.savedToDb
                              ? 'Request saved in BatchFlow Admin Inbox'
                              : 'Setup summary prepared for handoff'}
                        </h2>
                      </div>
                      <CheckCircle size={24} weight="regular" className="text-[#16A34A] dark:text-[#4CC38A] shrink-0" />
                    </div>

                    <Hairline />

                    <p className={`${TEXT_STYLE.body6} text-pretty text-[#52525B] dark:text-[#A1A1AA]`}>
                      {submittedResult.emailDelivered
                        ? `Your setup request for ${submittedResult.topic} has been delivered to ${submittedResult.recipientEmail}. Replies go directly to ${submittedResult.email} or +91 ${submittedResult.phone}.`
                        : submittedResult.savedToDb
                          ? `Logged under ${submittedResult.topic} in our Admin Inbox. You can also send this exact ticket directly on WhatsApp or Gmail below.`
                          : `Click WhatsApp, Gmail Web, or Mail App below to dispatch ticket ${submittedResult.ticketId} with your full details attached.`}
                    </p>

                    <div className="grid sm:grid-cols-3 gap-3">
                      <a
                        href={buildLiveWhatsAppLink(submittedResult)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${TEXT_STYLE.buttonSm} inline-flex items-center justify-center gap-2 rounded-lg bg-[#16A34A] hover:bg-[#15803D] px-3 py-2 text-white transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]`}
                      >
                        <WhatsappLogo size={16} weight="regular" />
                        <span>Send on WhatsApp</span>
                      </a>

                      <a
                        href={buildGmailComposeLink(submittedResult)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${TEXT_STYLE.buttonSm} inline-flex items-center justify-center gap-2 rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                      >
                        <EnvelopeSimple size={16} weight="regular" className="text-[#52525B] dark:text-[#A1A1AA]" />
                        <span>Gmail Web</span>
                      </a>

                      <a
                        href={buildMailtoLink(submittedResult)}
                        className={`${TEXT_STYLE.buttonSm} inline-flex items-center justify-center gap-2 rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                      >
                        <PaperPlaneTilt size={16} weight="regular" className="text-[#52525B] dark:text-[#A1A1AA]" />
                        <span>Mail app</span>
                      </a>
                    </div>

                    <Hairline />

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSubmittedResult(null);
                          setName('');
                          setPhone('');
                          setEmail('');
                          setInstituteName('');
                          setMessage('');
                        }}
                        className={`${TEXT_STYLE.title4} text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded`}
                      >
                        Prepare another inquiry
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="form-panel"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3, ease: EASE_OUT }}
                    onSubmit={handleSubmit}
                    className="space-y-4"
                  >
                    <BotProtectionFields
                      honeypot={honeypot}
                      onHoneypotChange={setHoneypot}
                      onBotTokenReady={setBotToken}
                    />

                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h2 className={`${TEXT_STYLE.heading5} text-[#09090B] dark:text-[#FFFFFF]`}>
                          Tell us about your coaching class
                        </h2>
                        <p className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] mt-1`}>
                          Select your onboarding topic and batch scale to generate your live routing slip
                        </p>
                      </div>

                      {emailConfigured === null ? (
                        <div
                          aria-label="Checking dispatch route"
                          className="h-4 w-32 rounded bg-[#F4F4F5] dark:bg-[#272727]"
                        />
                      ) : (
                        <span className={`${TEXT_STYLE.caption4} font-mono-num text-[#52525B] dark:text-[#A1A1AA]`}>
                          {emailConfigured ? 'Direct email active' : 'Inbox routing ready'}
                        </span>
                      )}
                    </div>

                    {/* Topic Selector */}
                    <div className="space-y-2">
                      <label className={`${TEXT_STYLE.caption4} block text-[#52525B] dark:text-[#A1A1AA]`}>
                        What do you need help with?
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {TOPIC_PRESETS.map((preset) => {
                          const selected = preset.id === selectedPresetId;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setSelectedPresetId(preset.id)}
                              className={`${TEXT_STYLE.caption4} rounded-lg border px-3 py-2 transition-[background-color,border-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                                selected
                                  ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#1D4ED8] dark:bg-[#3B82F6] text-white'
                                  : 'border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Student Scale Selector */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className={`${TEXT_STYLE.caption4} block text-[#52525B] dark:text-[#A1A1AA]`}>
                          Student count
                        </label>
                        <span className={`${TEXT_STYLE.caption4} font-mono-num text-[#1D4ED8] dark:text-[#60A5FA]`}>
                          Recommended: {activeScale.planLabel} ({activeScale.priceLabel})
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {BATCH_SCALES.map((scale) => {
                          const selected = scale.id === selectedScaleId;
                          return (
                            <button
                              key={scale.id}
                              type="button"
                              onClick={() => setSelectedScaleId(scale.id)}
                              className={`flex flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left transition-[background-color,border-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                                selected
                                  ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#1F1F1F]'
                                  : 'border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] hover:bg-[#F4F4F5] dark:hover:bg-[#272727]'
                              }`}
                            >
                              <span className={`${TEXT_STYLE.caption4} font-mono-num text-[#09090B] dark:text-[#FFFFFF]`}>
                                {scale.rangeLabel}
                              </span>
                              <span className={`${TEXT_STYLE.caption5} font-mono-num text-[#52525B] dark:text-[#A1A1AA]`}>
                                {scale.priceLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Input Grid */}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label htmlFor="contact-name" className={`${TEXT_STYLE.caption4} block text-[#52525B] dark:text-[#A1A1AA]`}>
                          Full name
                        </label>
                        <input
                          id="contact-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Faisal Zariwala"
                          className={`${TEXT_STYLE.body6} w-full rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] placeholder:text-[#71717A] outline-none focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 transition-colors duration-300`}
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="contact-phone" className={`${TEXT_STYLE.caption4} block text-[#52525B] dark:text-[#A1A1AA]`}>
                            WhatsApp or mobile
                          </label>
                          <span
                            className={`${TEXT_STYLE.caption4} font-mono-num ${
                              phone.length === 10
                                ? 'text-[#16A34A] dark:text-[#4CC38A]'
                                : phone.length > 0
                                  ? 'text-[#D97706]'
                                  : 'text-[#71717A] dark:text-[#A1A1AA]'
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
                          onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                          placeholder="Ten digit number"
                          className={`${TEXT_STYLE.body6} font-mono-num w-full rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] placeholder:text-[#71717A] outline-none focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 transition-colors duration-300`}
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label htmlFor="contact-email" className={`${TEXT_STYLE.caption4} block text-[#52525B] dark:text-[#A1A1AA]`}>
                          Email address
                        </label>
                        <input
                          id="contact-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className={`${TEXT_STYLE.body6} w-full rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] placeholder:text-[#71717A] outline-none focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 transition-colors duration-300`}
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor="contact-institute" className={`${TEXT_STYLE.caption4} block text-[#52525B] dark:text-[#A1A1AA]`}>
                            Coaching class name
                          </label>
                          <span className={`${TEXT_STYLE.caption5} text-[#71717A] dark:text-[#A1A1AA]`}>
                            Optional
                          </span>
                        </div>
                        <input
                          id="contact-institute"
                          type="text"
                          value={instituteName}
                          onChange={(e) => setInstituteName(e.target.value)}
                          placeholder="Apex Coaching Classes"
                          className={`${TEXT_STYLE.body6} w-full rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] placeholder:text-[#71717A] outline-none focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 transition-colors duration-300`}
                        />
                      </div>
                    </div>

                    {/* Format Priorities */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] mr-1`}>
                        Batch focus:
                      </span>
                      {SESSION_FORMATS.map((fmt) => {
                        const active = selectedFormats.includes(fmt);
                        return (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => toggleFormat(fmt)}
                            className={`${TEXT_STYLE.caption4} inline-flex items-center gap-1 rounded-md border px-2 py-1 transition-[background-color,border-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                              active
                                ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#272727] text-[#1D4ED8] dark:text-[#60A5FA]'
                                : 'border-[#E4E4E7] dark:border-[#313131] text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF]'
                            }`}
                          >
                            {active && <Check size={12} weight="regular" />}
                            <span>{fmt}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="contact-message" className={`${TEXT_STYLE.caption4} block text-[#52525B] dark:text-[#A1A1AA]`}>
                        Message
                      </label>
                      <textarea
                        id="contact-message"
                        rows={3}
                        required
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder={activePreset.placeholderHint}
                        className={`${TEXT_STYLE.body6} w-full rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] p-3 text-[#09090B] dark:text-[#FFFFFF] placeholder:text-[#71717A] outline-none focus-visible:border-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#1D4ED8]/20 transition-colors duration-300`}
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                      <span className={`${TEXT_STYLE.caption5} inline-flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA]`}>
                        <ShieldCheck size={16} weight="regular" className="text-[#16A34A] dark:text-[#4CC38A] shrink-0" />
                        <span>Direct team review with private isolated inbox</span>
                      </span>

                      <button
                        type="submit"
                        disabled={submitting}
                        className={`${TEXT_STYLE.buttonSm} inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-2 text-white transition-[background-color,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-2`}
                      >
                        <PaperPlaneTilt size={16} weight="regular" className={submitting ? 'opacity-60' : ''} />
                        <span>{submitting ? 'Dispatching inquiry' : 'Send setup request'}</span>
                      </button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>

            {/* Right 5 Columns — Live Studio Dispatch Dossier (rounded-3xl p-4 sm:p-6) */}
            <aside className="lg:col-span-5 rounded-3xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={`${TEXT_STYLE.caption4} font-mono-num text-[#52525B] dark:text-[#A1A1AA]`}>
                    Live dispatch dossier
                  </p>
                  <h2 className={`${TEXT_STYLE.title3} text-[#09090B] dark:text-[#FFFFFF] mt-1`}>
                    {activePreset.topicValue}
                  </h2>
                </div>
                <span className={`${TEXT_STYLE.caption4} rounded-md border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-2 py-1 font-mono-num text-[#1D4ED8] dark:text-[#60A5FA]`}>
                  {activeScale.planLabel}
                </span>
              </div>

              <Hairline />

              {/* Nested Ledger Block: rounded-3xl parent + p-4 gap -> inner rounded-lg */}
              <div className="rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] p-4 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>Recipient</span>
                  <span className={`${TEXT_STYLE.caption4} col-span-2 font-mono-num text-[#09090B] dark:text-[#FFFFFF] text-right truncate`}>
                    {SUPPORT_EMAIL}
                  </span>

                  <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>Sender</span>
                  <span className={`${TEXT_STYLE.caption4} col-span-2 text-[#09090B] dark:text-[#FFFFFF] text-right truncate`}>
                    {name.trim() || 'Prospective tuition owner'}
                  </span>

                  <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>Workspace</span>
                  <span className={`${TEXT_STYLE.caption4} col-span-2 text-[#09090B] dark:text-[#FFFFFF] text-right truncate`}>
                    {instituteName.trim() || 'Coaching class'}
                  </span>

                  <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>Scale</span>
                  <span className={`${TEXT_STYLE.caption4} col-span-2 font-mono-num text-[#09090B] dark:text-[#FFFFFF] text-right`}>
                    {activeScale.rangeLabel} · {activeScale.priceLabel}
                  </span>
                </div>

                <Hairline />

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>
                      Draft excerpt
                    </span>
                    <span className={`${TEXT_STYLE.caption5} font-mono-num text-[#52525B] dark:text-[#A1A1AA]`}>
                      {message.trim().length} characters
                    </span>
                  </div>
                  <p className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] line-clamp-3 min-h-12`}>
                    {message.trim() || activeScale.summary}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className={`${TEXT_STYLE.caption4} text-[#09090B] dark:text-[#FFFFFF]`}>
                  Preparation plan for this scope
                </p>
                <ul className="space-y-2">
                  {activePreset.checklist.map((item, idx) => (
                    <li key={item} className="flex items-start gap-3">
                      <span className={`${TEXT_STYLE.caption4} font-mono-num text-[#1D4ED8] dark:text-[#60A5FA] shrink-0`}>
                        0{idx + 1}
                      </span>
                      <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Hairline />

              <div className="space-y-2">
                <p className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>
                  Send this live draft directly
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <a
                    href={buildLiveWhatsAppLink()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${TEXT_STYLE.caption4} inline-flex items-center justify-center gap-1 rounded-lg bg-[#16A34A] hover:bg-[#15803D] px-3 py-2 text-white transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A]`}
                  >
                    <WhatsappLogo size={16} weight="regular" className="shrink-0" />
                    <span>WhatsApp</span>
                  </a>
                  <a
                    href={buildGmailComposeLink()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${TEXT_STYLE.caption4} inline-flex items-center justify-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                  >
                    <EnvelopeSimple size={16} weight="regular" className="text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
                    <span>Gmail</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void copyText('slip', formattedDispatchPreview, 'Dispatch dossier')}
                    className={`${TEXT_STYLE.caption4} inline-flex items-center justify-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                  >
                    {copiedKey === 'slip' ? (
                      <Check size={16} weight="regular" className="text-[#16A34A] dark:text-[#4CC38A] shrink-0" />
                    ) : (
                      <Copy size={16} weight="regular" className="text-[#52525B] dark:text-[#A1A1AA] shrink-0" />
                    )}
                    <span>{copiedKey === 'slip' ? 'Copied' : 'Copy slip'}</span>
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </section>

        {/* B11 Mandatory Word-by-Word Kinetic Tagline Reveal Band */}
        <TaglineRevealSection />

        {/* Argument & FAQ Sections (A2 Mid Page + Bottom Objection Handling) */}
        <section
          id="how-onboarding-works"
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-12 scroll-mt-24"
        >
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-[680px] space-y-2">
                <h2 className={`${TEXT_STYLE.heading3} text-balance text-[#09090B] dark:text-[#FFFFFF]`}>
                  How onboarding works
                </h2>
                <p className={`${TEXT_STYLE.body3} text-pretty text-[#52525B] dark:text-[#A1A1AA]`}>
                  Three predictable steps from inquiry to live classroom operations.
                </p>
              </div>
              <span className={`${TEXT_STYLE.caption4} inline-flex items-center gap-2 font-mono-num text-[#52525B] dark:text-[#A1A1AA]`}>
                <Clock size={16} weight="regular" />
                <span>9:00 AM to 9:00 PM IST</span>
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-3 items-stretch">
              {ONBOARDING_STEPS.map((item) => (
                <article
                  key={item.step}
                  className="rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <span className={`${TEXT_STYLE.caption4} inline-block font-mono-num text-[#1D4ED8] dark:text-[#60A5FA]`}>
                      Step {item.step}
                    </span>
                    <h3 className={`${TEXT_STYLE.title3} text-[#09090B] dark:text-[#FFFFFF]`}>
                      {item.title}
                    </h3>
                    <p className={`${TEXT_STYLE.body6} text-[#52525B] dark:text-[#A1A1AA]`}>
                      {item.desc}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Bottom 6-Question AEO FAQ + Final CTA Card */}
        <section
          id="contact-faq"
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pb-16 scroll-mt-24"
        >
          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-8 rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] p-4 sm:p-6 space-y-4">
              <div className="space-y-1">
                <h2 className={`${TEXT_STYLE.heading5} text-[#09090B] dark:text-[#FFFFFF]`}>
                  Frequently asked questions
                </h2>
                <p className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>
                  Plain answers about fees, batch migration, parent portals, and support hours.
                </p>
              </div>

              <div className="space-y-3">
                {CONTACT_FAQS.map((item, idx) => {
                  const open = openFaqIdx === idx;
                  return (
                    <div
                      key={item.q}
                      className="rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] p-4"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(open ? null : idx)}
                        aria-expanded={open}
                        className={`${TEXT_STYLE.title4} w-full flex items-center justify-between gap-3 text-left text-[#09090B] dark:text-[#FFFFFF] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded`}
                      >
                        <span>{item.q}</span>
                        <CaretDown
                          size={16}
                          weight="regular"
                          className={`shrink-0 text-[#52525B] dark:text-[#A1A1AA] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            open ? 'rotate-180 text-[#1D4ED8] dark:text-[#60A5FA]' : ''
                          }`}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {open && (
                          <motion.div
                            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                            transition={{ duration: 0.3, ease: EASE_OUT }}
                          >
                            <p className={`${TEXT_STYLE.body6} pt-3 text-[#52525B] dark:text-[#A1A1AA]`}>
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

            {/* Risk Reversal & Final CTA Card */}
            <aside className="lg:col-span-4 rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] p-6 space-y-4">
              <div className="space-y-2">
                <Users size={24} weight="regular" className="text-[#1D4ED8] dark:text-[#60A5FA]" />
                <h2 className={`${TEXT_STYLE.heading5} text-[#09090B] dark:text-[#FFFFFF]`}>
                  Start free, switch when ready
                </h2>
                <p className={`${TEXT_STYLE.body6} text-[#52525B] dark:text-[#A1A1AA]`}>
                  Begin with up to 20 active students at ₹0 with no credit card required, or request custom Institute provisioning above.
                </p>
              </div>

              <Hairline />

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={focusSetupComposer}
                  className={`${TEXT_STYLE.buttonSm} inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 py-2 text-white transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                >
                  <span>Request class setup</span>
                  <ArrowRight size={16} weight="regular" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedPresetId('upgrade');
                    setSelectedScaleId('institute');
                    focusSetupComposer();
                  }}
                  className={`${TEXT_STYLE.buttonSm} inline-flex w-full items-center justify-center rounded-lg border border-[#E4E4E7] dark:border-[#313131] bg-[#FAFAFA] dark:bg-[#1F1F1F] px-3 py-2 text-[#09090B] dark:text-[#FFFFFF] hover:bg-[#F4F4F5] dark:hover:bg-[#272727] transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]`}
                >
                  Estimate Institute plan
                </button>
              </div>

              <Hairline />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  href="/login"
                  className={`${TEXT_STYLE.caption4} text-[#1D4ED8] dark:text-[#60A5FA] hover:underline`}
                >
                  Tutor and parent login
                </Link>
                <Link
                  href="/student-login"
                  className={`${TEXT_STYLE.caption4} text-[#1D4ED8] dark:text-[#60A5FA] hover:underline`}
                >
                  Student PIN login
                </Link>
              </div>
            </aside>
          </div>
        </section>
      </main>

      {/* Ship-Complete Footer (B10: Privacy, Terms, and Navigation Links) */}
      <footer className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pb-8">
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`${TEXT_STYLE.caption4} text-[#09090B] dark:text-[#FFFFFF]`}>BatchFlow</span>
            <span className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA]`}>
              Multi tenant tuition and coaching platform
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/"
              className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300`}
            >
              Home
            </Link>
            <Link
              href="/register"
              className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300`}
            >
              Tutor signup
            </Link>
            <Link
              href="/login"
              className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300`}
            >
              Login
            </Link>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300 cursor-pointer`}
            >
              Privacy policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className={`${TEXT_STYLE.caption5} text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] transition-colors duration-300 cursor-pointer`}
            >
              Terms of use
            </button>
          </div>
        </div>
      </footer>

      {/* Privacy & Terms Info Modal (No 404 or # dead links) */}
      <AnimatePresence>
        {legalModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT }}
            onClick={() => setLegalModal(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={legalModal === 'privacy' ? 'Privacy policy' : 'Terms of use'}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.3, ease: EASE_OUT }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl border border-[#E4E4E7] dark:border-[#313131] bg-white dark:bg-[#181818] p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-4">
                <h2 className={`${TEXT_STYLE.heading5} text-[#09090B] dark:text-[#FFFFFF]`}>
                  {legalModal === 'privacy' ? 'Privacy summary' : 'Terms of service summary'}
                </h2>
                <button
                  type="button"
                  onClick={() => setLegalModal(null)}
                  className={`${TEXT_STYLE.caption4} rounded-lg border border-[#E4E4E7] dark:border-[#313131] px-3 py-1 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#09090B] dark:hover:text-[#FFFFFF] cursor-pointer`}
                >
                  Close
                </button>
              </div>
              <Hairline />
              <p className={`${TEXT_STYLE.body6} text-[#52525B] dark:text-[#A1A1AA]`}>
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
