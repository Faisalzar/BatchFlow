'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Loader2,
  Mail,
  Menu,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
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
  rangeLabel: string;
  planLabel: string;
  priceLabel: string;
  summary: string;
}

const TOPIC_PRESETS: TopicPreset[] = [
  {
    id: 'launch',
    label: 'New launch',
    topicValue: 'New Coaching Class Onboarding',
    checklist: [
      'Workspace URL and invite code generated',
      'Standards, batch slots, and UPI ID configured',
      'First parent invites and student PINs issued',
    ],
    placeholderHint: 'Mention your standards (KG–10th, 11th–12th, JEE/NEET), batch timings, or setup questions...',
  },
  {
    id: 'upgrade',
    label: 'Pro or Institute',
    topicValue: 'Pro / Institute Plan Upgrade',
    checklist: [
      'Student capacity expansion reviewed',
      'Co-teacher permissions and branch roles',
      'Monthly fee installments and expense ledger check',
    ],
    placeholderHint: 'Share your expected active student strength, branches, or billing questions...',
  },
  {
    id: 'migration',
    label: 'Student migration',
    topicValue: 'Bulk Student Migration',
    checklist: [
      'Existing student roster and parent numbers prepared',
      'Join dates aligned so past months stay excluded',
      'Parent portal linking verified against mobile numbers',
    ],
    placeholderHint: 'Tell us roughly how many students and registers you want to bring over...',
  },
  {
    id: 'access',
    label: 'Portal access',
    topicValue: 'Parent / Student Access Help',
    checklist: [
      'Tutor invite code and student 4-digit PIN verified',
      'Parent phone link or password reset checked',
      'Confirmed workspace visibility across portals',
    ],
    placeholderHint: 'Mention your coaching class name, registered number, or portal sign-in issue...',
  },
  {
    id: 'support',
    label: 'Tech support',
    topicValue: 'Technical Support',
    checklist: [
      'Workspace state and recent activity inspected',
      'Attendance, fee ledger, or PDF output checked',
      'Direct follow-up on email or WhatsApp',
    ],
    placeholderHint: 'Describe what screen you were on and what happened...',
  },
];

const BATCH_SCALES: BatchScaleOption[] = [
  {
    id: 'free',
    rangeLabel: 'Up to 20 students',
    planLabel: 'Free tier',
    priceLabel: '₹0 / month',
    summary: 'Single tutor workspace with attendance, cash/UPI fees, and parent portal',
  },
  {
    id: 'pro',
    rangeLabel: '21 – 200 students',
    planLabel: 'Pro tier',
    priceLabel: '₹999 / month',
    summary: 'Full fee reminders, homework uploads, quiz attempts, and PDF reports',
  },
  {
    id: 'institute',
    rangeLabel: '200+ students',
    planLabel: 'Institute tier',
    priceLabel: '₹2,999 / month',
    summary: 'Higher student quota, co-teacher permissions, QR door check-in, and priority onboarding',
  },
];

const SESSION_FORMATS = ['Morning batch', 'Evening batch', 'Weekly tests', 'Study materials'] as const;

const SUPPORT_STEPS = [
  {
    step: '01',
    title: 'Validated dispatch',
    desc: 'Your message gets a reference code and routes straight to zariwalafaisal@gmail.com and the Admin Inbox.',
  },
  {
    step: '02',
    title: 'Direct founder review',
    desc: 'Real help from our setup team on custom classes, student limits, or parent portal linking.',
  },
  {
    step: '03',
    title: 'Same-day launch',
    desc: 'Batches, direct zero-fee UPI QR receipts, and WhatsApp alerts go live in one session.',
  },
];

const CONTACT_FAQS = [
  {
    q: 'Does BatchFlow take a commission on UPI student fees?',
    a: 'No. Parents scan your direct UPI ID or QR code and the payment settles directly into your bank account with zero gateway fee.',
  },
  {
    q: 'Can our coaching class migrate existing batches smoothly?',
    a: 'Yes. You can create a workspace in under a minute, configure levels from KG to 10th, 11th–12th, JEE/NEET, or degree courses, and reach us here for bulk setup help.',
  },
  {
    q: 'How fast does WhatsApp or Email onboarding support reply?',
    a: 'Inquiries submitted on this page or sent to +91 88796 06491 are normally answered the same day between 9:00 AM and 9:00 PM IST.',
  },
];

function computeIstDeskState(hhmm: string | null): { isOpen: boolean; statusText: string; etaText: string } {
  if (!hhmm) {
    return {
      isOpen: true,
      statusText: 'Desk hours · 9:00 AM – 9:00 PM IST',
      etaText: 'Same-day reply on WhatsApp & Email',
    };
  }
  const hour = Number.parseInt(hhmm.slice(0, 2), 10);
  const isOpen = Number.isFinite(hour) && hour >= 9 && hour < 21;
  return isOpen
    ? {
        isOpen: true,
        statusText: `Desk open · ${hhmm} IST`,
        etaText: 'Replies active until 9:00 PM IST',
      }
    : {
        isOpen: false,
        statusText: `After hours · ${hhmm} IST`,
        etaText: 'Queued for 9:00 AM IST morning review',
      };
}

export default function ContactPage() {
  const { ready, currentUser } = useClassora();
  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  // Core inquiry state (synced identically with POST /api/contact schema)
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [instituteName, setInstituteName] = useState('');
  const [message, setMessage] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('launch');
  const [selectedScaleId, setSelectedScaleId] = useState<BatchScaleOption['id']>('pro');
  const [selectedFormats, setSelectedFormats] = useState<string[]>(['Morning batch', 'Evening batch']);

  // UI & dispatch state
  const [submitting, setSubmitting] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [submittedResult, setSubmittedResult] = useState<SubmittedContactResult | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [copiedKey, setCopiedKey] = useState<'email' | 'slip' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
      `BatchFlow Setup & Support Request`,
      `Topic: ${activePreset.topicValue}`,
      `Batch Scale: ${activeScale.rangeLabel} (${activeScale.planLabel})`,
      selectedFormats.length > 0 ? `Focus: ${selectedFormats.join(', ')}` : null,
      name.trim() ? `From: ${name.trim()}` : null,
      instituteName.trim() ? `Class: ${instituteName.trim()}` : null,
      phone ? `WhatsApp: +91 ${phone}` : null,
      email.trim() ? `Email: ${email.trim()}` : null,
      ``,
      message.trim() || '(Write your question on the left to preview the full message)',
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Please enter your full name.');
      return;
    }
    const phoneErr = getMobilePhoneError(phone, {
      required: true,
      label: 'WhatsApp / Mobile number',
    });
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 8) {
      toast.error('Please enter a short message (at least 8 characters).');
      return;
    }

    const enrichedMessage = [
      message.trim(),
      `---`,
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
        toast.error(data?.error || 'Could not dispatch message. Please try again.');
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
        toast.success(`Inquiry sent to ${nextResult.recipientEmail} (${nextResult.ticketId})`);
      } else if (nextResult.savedToDb) {
        toast.success(`Saved to Admin Inbox (${nextResult.ticketId})`);
      } else {
        toast.info(`Reference ${nextResult.ticketId} ready for WhatsApp or Gmail dispatch`);
      }
    } catch {
      toast.error('Network error while sending message. You can dispatch directly via WhatsApp below.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildLiveWhatsAppLink = (ticket?: SubmittedContactResult) => {
    const body = ticket
      ? [
          `BatchFlow Contact Request (${ticket.ticketId})`,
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
          `WhatsApp / Mobile: +91 ${ticket.phone}`,
          `Reply Email: ${ticket.email}`,
          ticket.instituteName ? `Class / Institute: ${ticket.instituteName}` : null,
          ``,
          `Message:`,
          ticket.message,
        ]
          .filter((line) => line !== null)
          .join('\n')
      : formattedDispatchPreview;
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(SUPPORT_EMAIL)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const buildMailtoLink = (ticket?: SubmittedContactResult) => {
    const subject = ticket
      ? `[${ticket.ticketId}] ${ticket.topic} — ${ticket.name}`
      : `${activePreset.topicValue} — BatchFlow Inquiry`;
    const body = ticket
      ? `Name: ${ticket.name}\nPhone: +91 ${ticket.phone}\nEmail: ${ticket.email}${ticket.instituteName ? `\nInstitute: ${ticket.instituteName}` : ''}\n\n${ticket.message}`
      : formattedDispatchPreview;
    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] dark:bg-[#0B0D14] text-[#111827] dark:text-[#EEF0F5]">
      {/* Quiet Editorial Header */}
      <header className="sticky top-0 z-40 border-b border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#0B0D14]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
          <Link href="/" className="shrink-0 min-w-0">
            <ClassoraLogo size="sm" subtitle="Tuition & Coaching OS" hideSubtitleOnMobile />
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4B5565] dark:text-[#A3A9B8]">
            <Link href="/" className="hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors">
              Home
            </Link>
            <a
              href="#desk-workbench"
              className="hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors"
            >
              Setup desk
            </a>
            <a
              href="#contact-faq"
              className="hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors"
            >
              Questions
            </a>
            <span className="text-[#111827] dark:text-[#EEF0F5] border-b-2 border-[#1D4ED8] dark:border-[#3B82F6] py-1">
              Contact
            </span>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <ThemeToggle />
            {!isAuthenticatedUser && (
              <Link
                href="/login"
                className="hidden sm:inline-flex items-center px-2 py-1 text-sm font-medium text-[#4B5565] dark:text-[#A3A9B8] hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors"
              >
                Log in
              </Link>
            )}
            <Link
              href={isAuthenticatedUser ? dashboardHref : '/register'}
              className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 sm:px-4 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              <span>{isAuthenticatedUser ? 'Dashboard' : 'Start free'}</span>
              <ArrowRight className="hidden sm:inline h-4 w-4" strokeWidth={1.5} />
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] text-[#111827] dark:text-[#EEF0F5] hover:bg-[#ECEFF4] dark:hover:bg-[#1A1E28] transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Menu className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
              className="md:hidden border-t border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] px-4 py-4 space-y-2"
            >
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-10 items-center rounded-lg px-3 text-sm font-medium text-[#111827] dark:text-[#EEF0F5] hover:bg-[#ECEFF4] dark:hover:bg-[#1A1E28] transition-colors"
              >
                Home
              </Link>
              <a
                href="#desk-workbench"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-10 items-center rounded-lg px-3 text-sm font-medium text-[#4B5565] dark:text-[#A3A9B8] hover:bg-[#ECEFF4] dark:hover:bg-[#1A1E28] transition-colors"
              >
                Setup desk &amp; live slip
              </a>
              <a
                href="#contact-faq"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-10 items-center rounded-lg px-3 text-sm font-medium text-[#4B5565] dark:text-[#A3A9B8] hover:bg-[#ECEFF4] dark:hover:bg-[#1A1E28] transition-colors"
              >
                Quick answers
              </a>
              <div className="pt-2 border-t border-black/[0.08] dark:border-white/[0.08] grid grid-cols-2 gap-2">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex h-10 items-center justify-center rounded-lg border border-black/[0.08] dark:border-white/[0.08] text-sm font-medium"
                >
                  Log in
                </Link>
                <Link
                  href="/student-login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex h-10 items-center justify-center rounded-lg border border-black/[0.08] dark:border-white/[0.08] text-sm font-medium"
                >
                  Student PIN login
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6">
        {/* Compact Grounded Intro Band (keeps composer + primary action inside 900px desktop fold) */}
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_OUT }}
          className="grid gap-5 lg:grid-cols-12 items-end pb-5 border-b border-black/[0.08] dark:border-white/[0.08]"
        >
          <div className="lg:col-span-7 space-y-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8] hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              <span>Back to home</span>
            </Link>

            <h1 className="text-2xl sm:text-[32px] font-medium tracking-[-0.025em] leading-[1.14] text-[#111827] dark:text-[#EEF0F5]">
              Direct setup and support for your coaching class
            </h1>

            <p className="max-w-xl text-sm text-[#4B5565] dark:text-[#A3A9B8] leading-relaxed">
              Reach the BatchFlow founder and onboarding desk directly to launch batches, migrate student registers, or resolve portal access.
            </p>
          </div>

          {/* Right Desk Status + Direct Contact Strip */}
          <div className="lg:col-span-5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-black/[0.06] dark:border-white/[0.06]">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[#111827] dark:text-[#EEF0F5] font-mono-num">
                <span
                  className={`h-2 w-2 rounded-full ${
                    deskState.isOpen ? 'bg-[#16A34A] dark:bg-[#4CC38A]' : 'bg-[#D97706]'
                  }`}
                />
                {deskState.statusText}
              </span>
              <span className="text-xs text-[#6B7487] dark:text-[#7A8296]">
                {deskState.etaText}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2">
              <a
                href={`https://wa.me/${SUPPORT_WHATSAPP_DIGITS}?text=${encodeURIComponent(
                  'Hello BatchFlow Support, I would like help setting up my coaching workspace.'
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 items-center justify-between gap-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-3 text-xs font-medium text-[#111827] dark:text-[#EEF0F5] hover:border-[#16A34A]/50 transition-colors whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  <WhatsAppIcon className="h-4 w-4 shrink-0 text-[#16A34A] dark:text-[#4CC38A]" />
                  <span className="font-mono-num">{SUPPORT_PHONE_DISPLAY}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#6B7487]" strokeWidth={1.5} />
              </a>

              <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-3 min-w-0">
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=BatchFlow%20Inquiry`}
                  className="flex items-center gap-2 min-w-0 text-xs font-medium text-[#111827] dark:text-[#EEF0F5] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors"
                >
                  <Mail className="h-4 w-4 shrink-0 text-[#4B5565] dark:text-[#A3A9B8]" strokeWidth={1.5} />
                  <span className="font-mono-num truncate">{SUPPORT_EMAIL}</span>
                </a>
                <button
                  type="button"
                  onClick={() => void copyText('email', SUPPORT_EMAIL, 'Email address')}
                  aria-label="Copy support email"
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] px-2 text-xs text-[#4B5565] dark:text-[#A3A9B8] hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors cursor-pointer"
                >
                  {copiedKey === 'email' ? (
                    <Check className="h-3.5 w-3.5 text-[#16A34A]" strokeWidth={1.5} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                  <span>{copiedKey === 'email' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Interactive Desk Workbench: 7-col Composer + 5-col Live Dispatch Slip */}
        <section
          id="desk-workbench"
          className="grid gap-8 lg:grid-cols-12 items-start scroll-mt-20"
        >
          {/* Left 7 Columns — Focused Message Composer */}
          <motion.div
            id="contact-form"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.06, ease: EASE_OUT }}
            className="lg:col-span-7 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] p-5 sm:p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] scroll-mt-20"
          >
            <AnimatePresence mode="wait">
              {submittedResult ? (
                <motion.div
                  key="submitted-panel"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25, ease: EASE_OUT }}
                  className="py-4 space-y-6"
                >
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-black/[0.08] dark:border-white/[0.08]">
                    <div className="space-y-1">
                      <p className="text-xs font-mono-num text-[#6B7487] dark:text-[#7A8296]">
                        Reference {submittedResult.ticketId}
                      </p>
                      <h2 className="text-2xl font-medium text-[#111827] dark:text-[#EEF0F5]">
                        {submittedResult.emailDelivered
                          ? `Message sent for ${submittedResult.name}`
                          : submittedResult.savedToDb
                            ? `Saved in BatchFlow Inbox`
                            : `Inquiry formatted and ready`}
                      </h2>
                    </div>
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-[#16A34A] dark:text-[#4CC38A]" strokeWidth={1.5} />
                  </div>

                  <p className="text-sm text-[#4B5565] dark:text-[#A3A9B8] leading-relaxed">
                    {submittedResult.emailDelivered
                      ? `Your request regarding ${submittedResult.topic} has been dispatched directly to ${submittedResult.recipientEmail}. Reply updates go to ${submittedResult.email} or +91 ${submittedResult.phone}.`
                      : submittedResult.savedToDb
                        ? `Logged under ${submittedResult.topic} in the Admin Inbox. You can also open it directly in WhatsApp or Gmail below for immediate handoff.`
                        : `Use WhatsApp, Gmail Web, or your mail client below to dispatch reference ${submittedResult.ticketId} directly.`}
                  </p>

                  <div className="grid sm:grid-cols-3 gap-3">
                    <a
                      href={buildLiveWhatsAppLink(submittedResult)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#16A34A] hover:bg-[#15803D] px-4 text-sm font-medium text-white transition-colors"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      <span>Send on WhatsApp</span>
                    </a>

                    <a
                      href={buildGmailComposeLink(submittedResult)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-4 text-sm font-medium hover:bg-[#ECEFF4] dark:hover:bg-[#222736] transition-colors"
                    >
                      <Mail className="h-4 w-4 text-[#4B5565] dark:text-[#A3A9B8]" strokeWidth={1.5} />
                      <span>Gmail Web</span>
                    </a>

                    <a
                      href={buildMailtoLink(submittedResult)}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-4 text-sm font-medium hover:bg-[#ECEFF4] dark:hover:bg-[#222736] transition-colors"
                    >
                      <Send className="h-4 w-4 text-[#4B5565] dark:text-[#A3A9B8]" strokeWidth={1.5} />
                      <span>Mail App</span>
                    </a>
                  </div>

                  <div className="pt-2 border-t border-black/[0.08] dark:border-white/[0.08] flex justify-end">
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
                      className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      Send another inquiry
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="form-panel"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  onSubmit={handleSubmit}
                  className="space-y-4"
                >
                  <BotProtectionFields
                    honeypot={honeypot}
                    onHoneypotChange={setHoneypot}
                    onBotTokenReady={setBotToken}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-medium text-[#111827] dark:text-[#EEF0F5]">
                        Tell us about your coaching class
                      </h2>
                      <p className="text-xs text-[#6B7487] dark:text-[#7A8296] mt-0.5">
                        Pick your intent and batch size to prepare your live dispatch slip
                      </p>
                    </div>
                    {emailConfigured !== null && (
                      <span className="text-xs font-mono-num text-[#6B7487] dark:text-[#7A8296]">
                        {emailConfigured ? 'Direct email + Admin Inbox active' : 'Admin Inbox + 1-tap handoff'}
                      </span>
                    )}
                  </div>

                  {/* Quick Topic Intent Chips */}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8]">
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
                            className={`h-8 rounded-lg px-3 text-xs font-medium border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] border-transparent text-white'
                                : 'bg-[#F5F7FA] dark:bg-[#1A1E28] border-black/[0.08] dark:border-white/[0.08] text-[#4B5565] dark:text-[#A3A9B8] hover:text-[#111827] dark:hover:text-[#EEF0F5]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Batch Size Selector */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8]">
                        Student count
                      </label>
                      <span className="text-xs font-mono-num text-[#1D4ED8] dark:text-[#60A5FA]">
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
                            className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#EFF6FF] dark:bg-[#1D4ED8]/15'
                                : 'border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] hover:bg-[#ECEFF4] dark:hover:bg-[#222736]'
                            }`}
                          >
                            <span className="text-xs font-medium text-[#111827] dark:text-[#EEF0F5] font-mono-num">
                              {scale.rangeLabel}
                            </span>
                            <span className="text-xs text-[#6B7487] dark:text-[#7A8296] font-mono-num">
                              {scale.priceLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Contact Fields */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8] mb-1">
                        Full name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Faisal Zariwala"
                        className="h-10 w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-3 text-sm text-[#111827] dark:text-[#EEF0F5] placeholder:text-[#6B7487] outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 transition-colors"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="contact-phone" className="block text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8]">
                          WhatsApp or mobile
                        </label>
                        <span
                          className={`text-xs font-mono-num ${
                            phone.length === 10
                              ? 'text-[#16A34A] dark:text-[#4CC38A]'
                              : phone.length > 0
                                ? 'text-[#D97706]'
                                : 'text-[#6B7487] dark:text-[#7A8296]'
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
                        placeholder="10-digit number"
                        className="h-10 w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-3 text-sm font-mono-num text-[#111827] dark:text-[#EEF0F5] placeholder:text-[#6B7487] outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="contact-email" className="block text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8] mb-1">
                        Email address
                      </label>
                      <input
                        id="contact-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="h-10 w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-3 text-sm text-[#111827] dark:text-[#EEF0F5] placeholder:text-[#6B7487] outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 transition-colors"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="contact-institute" className="block text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8]">
                          Coaching class name
                        </label>
                        <span className="text-xs text-[#6B7487] dark:text-[#7A8296]">Optional</span>
                      </div>
                      <input
                        id="contact-institute"
                        type="text"
                        value={instituteName}
                        onChange={(e) => setInstituteName(e.target.value)}
                        placeholder="Apex Coaching Classes"
                        className="h-10 w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-3 text-sm text-[#111827] dark:text-[#EEF0F5] placeholder:text-[#6B7487] outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 transition-colors"
                      />
                    </div>
                  </div>

                  {/* Optional Format Priorities */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[#6B7487] dark:text-[#7A8296] mr-1">
                      Setup priorities:
                    </span>
                    {SESSION_FORMATS.map((fmt) => {
                      const active = selectedFormats.includes(fmt);
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => toggleFormat(fmt)}
                          className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs border transition-colors cursor-pointer ${
                            active
                              ? 'border-[#1D4ED8]/40 bg-[#EFF6FF] dark:bg-[#1D4ED8]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'border-black/[0.08] dark:border-white/[0.08] text-[#6B7487] dark:text-[#7A8296] hover:text-[#111827] dark:hover:text-[#EEF0F5]'
                          }`}
                        >
                          {active && <Check className="h-3 w-3" strokeWidth={1.75} />}
                          <span>{fmt}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label htmlFor="contact-message" className="block text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8] mb-1">
                      Message
                    </label>
                    <textarea
                      id="contact-message"
                      rows={2}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={activePreset.placeholderHint}
                      className="w-full rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] p-3 text-sm text-[#111827] dark:text-[#EEF0F5] placeholder:text-[#6B7487] outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 transition-colors"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <span className="inline-flex items-center gap-2 text-xs text-[#6B7487] dark:text-[#7A8296]">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A] dark:text-[#4CC38A]" strokeWidth={1.5} />
                      <span>Direct team review · no automated drip mail</span>
                    </span>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-5 text-sm font-medium text-white transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <Send className="h-4 w-4" strokeWidth={1.5} />
                      )}
                      <span>{submitting ? 'Dispatching' : 'Dispatch message'}</span>
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Right 5 Columns — Signature Moment: Live Dispatch & Setup Slip */}
          <motion.aside
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.12, ease: EASE_OUT }}
            className="lg:col-span-5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-5"
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-black/[0.08] dark:border-white/[0.08]">
              <div>
                <p className="text-xs font-mono-num text-[#6B7487] dark:text-[#7A8296]">
                  Live dispatch slip
                </p>
                <h2 className="text-base font-medium text-[#111827] dark:text-[#EEF0F5] mt-0.5">
                  {activePreset.topicValue}
                </h2>
              </div>
              <span className="rounded-md border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-2.5 py-1 text-xs font-mono-num font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                {activeScale.planLabel}
              </span>
            </div>

            {/* Tactile Coaching Register Slip Preview */}
            <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] p-4 space-y-3">
              <div className="grid grid-cols-3 gap-2 text-xs">
                <span className="text-[#6B7487] dark:text-[#7A8296]">Recipient</span>
                <span className="col-span-2 font-mono-num text-[#111827] dark:text-[#EEF0F5] text-right truncate">
                  {SUPPORT_EMAIL}
                </span>

                <span className="text-[#6B7487] dark:text-[#7A8296]">Sender</span>
                <span className="col-span-2 text-[#111827] dark:text-[#EEF0F5] text-right truncate">
                  {name.trim() || 'Prospective tuition owner'}
                </span>

                <span className="text-[#6B7487] dark:text-[#7A8296]">Class</span>
                <span className="col-span-2 text-[#111827] dark:text-[#EEF0F5] text-right truncate">
                  {instituteName.trim() || 'Coaching workspace'}
                </span>

                <span className="text-[#6B7487] dark:text-[#7A8296]">Batch size</span>
                <span className="col-span-2 font-mono-num text-[#111827] dark:text-[#EEF0F5] text-right">
                  {activeScale.rangeLabel} · {activeScale.priceLabel}
                </span>
              </div>

              <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-1">
                <div className="flex items-center justify-between text-xs text-[#6B7487] dark:text-[#7A8296]">
                  <span>Message preview</span>
                  <span className="font-mono-num">{message.trim().length} chars</span>
                </div>
                <p className="text-xs text-[#4B5565] dark:text-[#A3A9B8] leading-relaxed line-clamp-3 min-h-12">
                  {message.trim() || activeScale.summary}
                </p>
              </div>
            </div>

            {/* Matched Setup Checklist */}
            <div className="space-y-3">
              <p className="text-xs font-medium text-[#4B5565] dark:text-[#A3A9B8]">
                What our team prepares for this request
              </p>
              <ul className="space-y-2">
                {activePreset.checklist.map((item, idx) => (
                  <li key={item} className="flex items-start gap-3 text-xs text-[#4B5565] dark:text-[#A3A9B8]">
                    <span className="font-mono-num text-[#1D4ED8] dark:text-[#60A5FA] shrink-0">
                      0{idx + 1}
                    </span>
                    <span className="leading-relaxed">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Instant Handoff Actions Using Live Slip Context */}
            <div className="pt-3 border-t border-black/[0.08] dark:border-white/[0.08] space-y-2">
              <p className="text-xs text-[#6B7487] dark:text-[#7A8296]">
                Prefer sending this draft directly
              </p>
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={buildLiveWhatsAppLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] px-2.5 text-xs font-medium text-white transition-colors"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>WhatsApp</span>
                </a>
                <a
                  href={buildGmailComposeLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-2.5 text-xs font-medium hover:bg-[#ECEFF4] dark:hover:bg-[#222736] transition-colors"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[#4B5565] dark:text-[#A3A9B8]" strokeWidth={1.5} />
                  <span>Gmail</span>
                </a>
                <button
                  type="button"
                  onClick={() => void copyText('slip', formattedDispatchPreview, 'Dispatch slip')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-[#F5F7FA] dark:bg-[#1A1E28] px-2.5 text-xs font-medium hover:bg-[#ECEFF4] dark:hover:bg-[#222736] transition-colors cursor-pointer"
                >
                  {copiedKey === 'slip' ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" strokeWidth={1.5} />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0 text-[#4B5565] dark:text-[#A3A9B8]" strokeWidth={1.5} />
                  )}
                  <span>{copiedKey === 'slip' ? 'Copied' : 'Copy slip'}</span>
                </button>
              </div>
            </div>
          </motion.aside>
        </section>

        {/* Bottom Balanced Grid: Support SLA Steps + FAQ Accordion */}
        <section
          id="contact-faq"
          className="grid gap-8 lg:grid-cols-12 items-stretch pt-4 border-t border-black/[0.08] dark:border-white/[0.08] scroll-mt-20"
        >
          <div className="lg:col-span-5 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] p-6 flex flex-col justify-between gap-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-medium text-[#111827] dark:text-[#EEF0F5]">
                  How onboarding works
                </h2>
                <span className="inline-flex items-center gap-1.5 text-xs font-mono-num text-[#6B7487] dark:text-[#7A8296]">
                  <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                  9 AM – 9 PM IST
                </span>
              </div>

              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {SUPPORT_STEPS.map((item) => (
                  <div key={item.step} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="font-mono-num text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] mt-0.5 shrink-0">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-sm font-medium text-[#111827] dark:text-[#EEF0F5]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[#4B5565] dark:text-[#A3A9B8] leading-relaxed mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs text-[#4B5565] dark:text-[#A3A9B8]">
              <span className="inline-flex items-center gap-2">
                <Users className="h-4 w-4 shrink-0 text-[#4B5565] dark:text-[#A3A9B8]" strokeWidth={1.5} />
                <span>Need multi-branch Institute pricing?</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedPresetId('upgrade');
                  setSelectedScaleId('institute');
                  document.getElementById('contact-form')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer shrink-0"
              >
                Pre-fill quote
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C] p-6 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="space-y-4">
              <h2 className="text-base font-medium text-[#111827] dark:text-[#EEF0F5]">
                Quick answers
              </h2>
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {CONTACT_FAQS.map((item, idx) => {
                  const open = openFaqIdx === idx;
                  return (
                    <div key={item.q} className="py-3 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(open ? null : idx)}
                        aria-expanded={open}
                        className="w-full flex items-center justify-between gap-3 text-left text-sm font-medium text-[#111827] dark:text-[#EEF0F5] cursor-pointer"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#6B7487] transition-transform duration-200 ${
                            open ? 'rotate-180 text-[#1D4ED8] dark:text-[#60A5FA]' : ''
                          }`}
                          strokeWidth={1.5}
                        />
                      </button>
                      <AnimatePresence initial={false}>
                        {open && (
                          <motion.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.16, ease: EASE_OUT }}
                          >
                            <p className="pt-2 text-xs sm:text-sm text-[#4B5565] dark:text-[#A3A9B8] leading-relaxed">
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

            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7487] dark:text-[#7A8296]">
              <span>Already have an invite code or student PIN?</span>
              <div className="flex items-center gap-4 font-medium">
                <Link href="/login" className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline">
                  Tutor &amp; Parent login
                </Link>
                <Link href="/student-login" className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline">
                  Student PIN login
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#11141C]">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 py-5 text-xs text-[#6B7487] dark:text-[#7A8296]">
          <span>BatchFlow · Coaching &amp; tuition operations</span>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors">
              Home
            </Link>
            <Link href="/register" className="hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors">
              Tutor signup
            </Link>
            <Link href="/login" className="hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors">
              Login
            </Link>
            <Link href="/student-login" className="hover:text-[#111827] dark:hover:text-[#EEF0F5] transition-colors">
              Student portal
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
