'use client';

import React, { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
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
  CurrencyInr,
  EnvelopeSimple,
  Globe,
  Lightning,
  List,
  PaperPlaneTilt,
  ShieldCheck,
  Sparkle,
  Users,
  WhatsappLogo,
  X,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import AnimatedList, { type AnimatedListItem } from '@/components/AnimatedList';
import ClickSpark from '@/components/ClickSpark';
import Counter from '@/components/Counter';
import GlareHover from '@/components/GlareHover';
import MagicBento, { type MagicBentoItem } from '@/components/MagicBento';
import Magnet from '@/components/Magnet';
import SpotlightCard from '@/components/SpotlightCard';
import Stepper, { Step } from '@/components/Stepper';
import TiltedCard from '@/components/TiltedCard';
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
  shortDesc: string;
  tag: string;
  topicValue: string;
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
    shortDesc: 'Custom class URL, invite code, batch slots & UPI ID',
    tag: '01',
    topicValue: 'New Coaching Class Onboarding',
    placeholderHint:
      'Share your standards (KG to 10th, 11th & 12th, JEE / NEET), batch timings, or setup questions...',
  },
  {
    id: 'upgrade',
    label: 'Pro or Institute',
    shortDesc: 'Student quota expansion, staff permissions & fees',
    tag: '02',
    topicValue: 'Pro / Institute Plan Upgrade',
    placeholderHint:
      'Share expected student count, branch count, or custom plan questions...',
  },
  {
    id: 'migration',
    label: 'Student migration',
    shortDesc: 'Move active paper/Excel rosters & parent numbers',
    tag: '03',
    topicValue: 'Bulk Student Migration',
    placeholderHint:
      'Tell us roughly how many students and registers you plan to move over...',
  },
  {
    id: 'access',
    label: 'Portal access',
    shortDesc: 'Parent mobile linkage, invite code & 4-digit PIN',
    tag: '04',
    topicValue: 'Parent / Student Access Help',
    placeholderHint:
      'Mention your coaching class name, mobile number, or sign in question...',
  },
  {
    id: 'support',
    label: 'Technical support',
    shortDesc: 'Attendance, UPI receipt PDFs & WhatsApp alerts',
    tag: '05',
    topicValue: 'Technical Support',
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
    summary: 'Growing classes using full fee reminders, homework photos, timed quizzes & PDFs',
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

function getTopicIcon(id: string) {
  if (id === 'upgrade') return <Sparkle size={16} weight="duotone" />;
  if (id === 'migration') return <Users size={16} weight="duotone" />;
  if (id === 'access') return <ShieldCheck size={16} weight="duotone" />;
  if (id === 'support') return <Clock size={16} weight="duotone" />;
  return <PaperPlaneTilt size={16} weight="duotone" />;
}

export default function ContactPage() {
  const { ready, currentUser } = useClassora();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const prefersReducedMotion = useReducedMotion();

  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  // Form & workspace state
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

  // Fluxora-aligned custom CSS variable maps for React Bits components
  const emberListStyle = useMemo(
    () =>
      (isDark
        ? {
            '--al-frame': 'rgba(42, 14, 5, 0.72)',
            '--al-frame-edge': 'rgba(255, 138, 31, 0.16)',
            '--al-frame-highlight': 'rgba(255, 255, 255, 0.08)',
            '--al-tile': 'linear-gradient(180deg, rgba(66, 23, 8, 0.88) 0%, rgba(34, 10, 3, 0.92) 100%)',
            '--al-tile-edge': 'rgba(255, 255, 255, 0.08)',
            '--al-tile-highlight': 'rgba(255, 138, 31, 0.14)',
            '--al-well': 'rgba(255, 255, 255, 0.06)',
            '--al-ink': '#FFFFFF',
            '--al-muted': 'rgba(255, 255, 255, 0.62)',
          }
        : {
            '--al-frame': 'rgba(249, 241, 235, 0.92)',
            '--al-frame-edge': 'rgba(42, 11, 2, 0.09)',
            '--al-frame-highlight': 'rgba(255, 255, 255, 0.98)',
            '--al-tile': 'linear-gradient(180deg, #FFFFFF 0%, #FAF2EC 100%)',
            '--al-tile-edge': 'rgba(42, 11, 2, 0.09)',
            '--al-ink': '#180600',
            '--al-muted': 'rgba(87, 65, 55, 0.78)',
          }) as unknown as CSSProperties,
    [isDark]
  );

  const emberStepperStyle = useMemo(
    () =>
      (isDark
        ? {
            '--stepper-frame': 'rgba(42, 14, 5, 0.72)',
            '--stepper-frame-edge': 'rgba(255, 138, 31, 0.16)',
            '--stepper-frame-highlight': 'rgba(255, 255, 255, 0.08)',
            '--stepper-tile': 'linear-gradient(180deg, rgba(72, 26, 9, 0.92) 0%, rgba(38, 12, 3, 0.95) 100%)',
            '--stepper-tile-highlight': 'rgba(255, 138, 31, 0.16)',
            '--stepper-well': 'rgba(255, 255, 255, 0.06)',
            '--stepper-track': 'rgba(255, 255, 255, 0.12)',
            '--stepper-ink': '#FFFFFF',
            '--stepper-muted': 'rgba(255, 255, 255, 0.62)',
          }
        : {
            '--stepper-frame': 'rgba(249, 241, 235, 0.92)',
            '--stepper-frame-edge': 'rgba(42, 11, 2, 0.09)',
            '--stepper-tile': 'linear-gradient(180deg, #FFFFFF 0%, #FAF2EC 100%)',
            '--stepper-tile-edge': 'rgba(42, 11, 2, 0.09)',
            '--stepper-well': 'rgba(42, 11, 2, 0.05)',
            '--stepper-ink': '#180600',
            '--stepper-muted': 'rgba(87, 65, 55, 0.75)',
          }) as unknown as CSSProperties,
    [isDark]
  );

  const emberBentoStyle = useMemo(
    () =>
      (isDark
        ? {
            '--mb-surface': 'linear-gradient(160deg, rgba(46, 15, 5, 0.92) 0%, rgba(20, 6, 2, 0.96) 100%)',
            '--mb-edge': 'rgba(255, 138, 31, 0.14)',
            '--mb-highlight': 'rgba(255, 255, 255, 0.07)',
            '--mb-tile': 'linear-gradient(180deg, rgba(66, 23, 8, 0.85) 0%, rgba(36, 11, 3, 0.9) 100%)',
            '--mb-tile-edge': 'rgba(255, 255, 255, 0.09)',
            '--mb-tile-highlight': 'rgba(255, 138, 31, 0.15)',
            '--mb-well': 'rgba(255, 255, 255, 0.04)',
            '--mb-well-edge': 'rgba(255, 138, 31, 0.12)',
            '--mb-ink': '#FFFFFF',
            '--mb-muted': 'rgba(255, 255, 255, 0.68)',
          }
        : {
            '--mb-surface': 'linear-gradient(180deg, #FFFFFF 0%, #FAF2EC 100%)',
            '--mb-edge': 'rgba(42, 11, 2, 0.10)',
            '--mb-tile': 'linear-gradient(180deg, #FFFFFF 0%, #FBF5F0 100%)',
            '--mb-tile-edge': 'rgba(42, 11, 2, 0.09)',
            '--mb-well': 'rgba(42, 11, 2, 0.03)',
            '--mb-well-edge': 'rgba(42, 11, 2, 0.08)',
            '--mb-ink': '#180600',
            '--mb-muted': 'rgba(87, 65, 55, 0.78)',
          }) as unknown as CSSProperties,
    [isDark]
  );

  const spotlightSurfaceStyle = useMemo(
    () =>
      ({
        '--spotlight-card-surface': isDark ? 'rgba(34, 11, 4, 0.82)' : 'rgba(255, 255, 255, 0.94)',
        '--spotlight-card-border': isDark ? 'rgba(255, 138, 31, 0.18)' : 'rgba(42, 11, 2, 0.11)',
        '--spotlight-card-shadow': isDark
          ? '0 26px 56px -24px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.10)'
          : '0 20px 44px -22px rgba(42, 11, 2, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.96)',
      }) as CSSProperties,
    [isDark]
  );

  const topicListItems: AnimatedListItem[] = useMemo(
    () =>
      TOPIC_PRESETS.map((preset) => ({
        id: preset.id,
        icon: getTopicIcon(preset.id),
        title: preset.label,
        description: preset.shortDesc,
        meta: preset.tag,
      })),
    []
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

  const bentoItems: MagicBentoItem[] = useMemo(
    () => [
      ...BATCH_SCALES.map((scale) => {
        const active = scale.id === selectedScaleId;
        return {
          id: `scale-${scale.id}`,
          title: scale.planLabel,
          onClick: () => focusDispatchConsole(scale.id),
          content: (
            <div className="flex flex-col justify-between h-full gap-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#FF3D00] dark:text-[#FF8A1F]">
                  {scale.planLabel}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-mono-num ${
                    active
                      ? 'bg-[#FF3D00] text-white'
                      : 'border border-[#2A0B02]/15 dark:border-white/15 text-[#574137] dark:text-white/60'
                  }`}
                >
                  {active ? 'Selected' : 'Select'}
                </span>
              </div>

              <div className="flex items-baseline gap-1 font-flux-display">
                <Counter
                  value={scale.priceNumeric}
                  prefix="₹"
                  locale="en-IN"
                  fontSize={28}
                  fontWeight={600}
                  textColor={isDark ? '#FFFFFF' : '#180600'}
                  tabular
                />
                <span className="text-xs opacity-60">/month</span>
              </div>

              <div>
                <p className="text-xs font-mono-num font-semibold">{scale.rangeLabel}</p>
                <p className="text-xs opacity-70 mt-1 leading-snug">{scale.summary}</p>
              </div>
            </div>
          ),
        } satisfies MagicBentoItem;
      }),
      {
        id: 'upi-cut',
        title: 'Direct UPI Settlement',
        content: (
          <div className="flex flex-col justify-between h-full gap-3">
            <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
              <span className="inline-flex items-center gap-1.5 text-[#FF3D00] dark:text-[#FF8A1F]">
                <CurrencyInr size={14} weight="bold" />
                <span>0% Commission</span>
              </span>
              <span className="text-[11px] opacity-60">UPI QR & Cash</span>
            </div>

            <div className="flex items-end gap-1.5 h-12 rounded-xl border border-[#2A0B02]/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] px-3 py-2">
              {[42, 64, 58, 78, 92, 100].map((pct, i) => (
                <span
                  key={i}
                  className="flex-1 rounded-sm"
                  style={{
                    height: `${pct}%`,
                    background:
                      i === 5
                        ? 'linear-gradient(180deg, #FF8A1F 0%, #FF3D00 100%)'
                        : isDark
                          ? 'rgba(255, 138, 31, 0.28)'
                          : 'rgba(255, 61, 0, 0.22)',
                  }}
                />
              ))}
            </div>

            <div>
              <h3 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">
                Direct UPI Settlement
              </h3>
              <p className="m-0 mt-1 text-xs opacity-70 leading-snug">
                Parent fees settle straight into your class bank account with zero cut.
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'same-day-rail',
        title: 'Same-Day Onboarding',
        content: (
          <div className="flex flex-col justify-between h-full gap-3">
            <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
              <span className="inline-flex items-center gap-1.5 text-[#FF3D00] dark:text-[#FF8A1F]">
                <Lightning size={14} weight="duotone" />
                <span>9 AM – 9 PM IST</span>
              </span>
              <span className="text-[11px] text-[#16A34A] dark:text-[#4ADE80]">Active Desk</span>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-mono-num">
              <span className="rounded-lg border border-[#2A0B02]/12 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.05] px-2.5 py-1.5">
                01 Ticket
              </span>
              <span className="opacity-40">→</span>
              <span className="rounded-lg border border-[#2A0B02]/12 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.05] px-2.5 py-1.5">
                02 Slots
              </span>
              <span className="opacity-40">→</span>
              <span className="rounded-lg border border-[#FF8A1F]/40 bg-[#FF3D00]/15 px-2.5 py-1.5 text-[#FF3D00] dark:text-[#FF8A1F] font-semibold">
                Live
              </span>
            </div>

            <div>
              <h3 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">
                Same-Day Onboarding
              </h3>
              <p className="m-0 mt-1 text-xs opacity-70 leading-snug">
                Every inquiry maps standards, batches, invite links, and PINs today.
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'privacy-shield',
        title: 'Isolated Records & Staff Lock',
        content: (
          <div className="flex flex-col justify-between h-full gap-3">
            <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
              <span className="inline-flex items-center gap-1.5 text-[#FF3D00] dark:text-[#FF8A1F]">
                <ShieldCheck size={14} weight="duotone" />
                <span>Multi-Tenant RLS</span>
              </span>
              <span className="text-[11px] opacity-60">Role Locked</span>
            </div>

            <div className="space-y-1.5 text-[11px] font-mono-num">
              <div className="flex items-center justify-between rounded-lg border border-[#2A0B02]/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.04] px-2.5 py-1.5">
                <span>Parent Row Isolation</span>
                <span className="text-[#16A34A] dark:text-[#4ADE80] font-semibold">ON</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#2A0B02]/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.04] px-2.5 py-1.5">
                <span>Assistant Fee Privacy</span>
                <span className="text-[#16A34A] dark:text-[#4ADE80] font-semibold">LOCKED</span>
              </div>
            </div>

            <div>
              <h3 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">
                Isolated Class & Staff Access
              </h3>
              <p className="m-0 mt-1 text-xs opacity-70 leading-snug">
                Assistant teachers mark attendance without viewing class fee totals.
              </p>
            </div>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedScaleId, isDark]
  );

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
    <div className="relative min-h-screen overflow-x-clip contact-ember-horizon bg-[#FCF7F3] dark:bg-[#120400] text-[#180600] dark:text-white transition-[background-color,color] duration-300">
      {/* Warm Ember Desktop Cursor Reticle */}
      <StudioCursor isDark={isDark} />

      {/* Header Navigation — Outlined Soft-Chip Capsule Matching Site-Wide Fluxora System */}
      <header className="relative z-30 mx-auto max-w-[1340px] flex items-center justify-between gap-4 px-5 sm:px-8 lg:px-12 pt-5 pb-4">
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
            className={isDark ? '[&_div>span:first-child]:!text-white [&_div>span:first-child>span]:!text-[#FF8A1F]' : ''}
          />
        </Link>

        {/* Outlined Capsule Nav where each item carries its own chip */}
        <nav
          aria-label="Contact sections"
          className="hidden lg:block p-[5px] border border-[#2A0B02]/12 dark:border-white/[0.14] rounded-xl bg-white/75 dark:bg-[#1C0A02]/55 backdrop-blur-md"
        >
          <ul className="flex items-center gap-[3px] m-0 p-0 list-none">
            <li>
              <Link
                href="/"
                data-cursor="cta"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-[#3F2A21] dark:text-white/85 bg-[#2A0B02]/[0.04] dark:bg-white/[0.05] hover:bg-[#2A0B02]/[0.09] dark:hover:bg-white/[0.14] transition-[background-color,color] duration-200"
              >
                <ArrowLeft size={13} weight="bold" />
                <span>Home</span>
              </Link>
            </li>
            <li>
              <a
                href="#setup-desk"
                data-cursor="cta"
                className="inline-flex items-center px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-[#3F2A21] dark:text-white/85 bg-[#2A0B02]/[0.04] dark:bg-white/[0.05] hover:bg-[#2A0B02]/[0.09] dark:hover:bg-white/[0.14] transition-[background-color,color] duration-200"
              >
                Contact Desk
              </a>
            </li>
            <li>
              <a
                href="#workflow"
                data-cursor="cta"
                className="inline-flex items-center px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-[#3F2A21] dark:text-white/85 bg-[#2A0B02]/[0.04] dark:bg-white/[0.05] hover:bg-[#2A0B02]/[0.09] dark:hover:bg-white/[0.14] transition-[background-color,color] duration-200"
              >
                Onboarding
              </a>
            </li>
            <li>
              <a
                href="#plans-bento"
                data-cursor="cta"
                className="inline-flex items-center px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-[#3F2A21] dark:text-white/85 bg-[#2A0B02]/[0.04] dark:bg-white/[0.05] hover:bg-[#2A0B02]/[0.09] dark:hover:bg-white/[0.14] transition-[background-color,color] duration-200"
              >
                Plans & FAQ
              </a>
            </li>
          </ul>
        </nav>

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
              className="flux-sweep inline-flex items-center gap-2 rounded-full min-h-[42px] px-5 py-2 text-[13.5px] font-semibold bg-[#180600] text-white hover:bg-[#3A1205] dark:bg-white dark:text-[#180600] dark:hover:bg-[#FFF4EC] shadow-[0_10px_26px_rgba(24,6,0,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
            >
              <span>{isAuthenticatedUser ? 'Open Portal' : 'Get Started'}</span>
            </Link>
          </ClickSpark>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden grid place-items-center w-11 h-11 rounded-[10px] border border-[#2A0B02]/15 dark:border-white/[0.16] bg-white/80 dark:bg-[#1C0A02]/55 backdrop-blur-md text-[#180600] dark:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
          >
            {mobileMenuOpen ? <X size={19} weight="bold" /> : <List size={19} weight="bold" />}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="fixed inset-x-3 top-[74px] z-50 lg:hidden rounded-[18px] border border-[#2A0B02]/15 dark:border-white/[0.14] bg-white/95 dark:bg-[#120500]/95 backdrop-blur-2xl p-5 shadow-2xl"
          >
            <ul className="m-0 mb-4 p-0 list-none grid gap-1">
              <li>
                <Link
                  href="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-[#180600] dark:text-white/90 hover:bg-black/5 dark:hover:bg-white/[0.08]"
                >
                  <span>Home</span>
                  <ArrowLeft size={16} />
                </Link>
              </li>
              <li>
                <a
                  href="#setup-desk"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-[#180600] dark:text-white/90 hover:bg-black/5 dark:hover:bg-white/[0.08]"
                >
                  <span>Contact Desk</span>
                  <ArrowRight size={16} />
                </a>
              </li>
              <li>
                <a
                  href="#workflow"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-[#180600] dark:text-white/90 hover:bg-black/5 dark:hover:bg-white/[0.08]"
                >
                  <span>Onboarding</span>
                  <ArrowRight size={16} />
                </a>
              </li>
              <li>
                <a
                  href="#plans-bento"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between px-3 py-3 rounded-[10px] text-base text-[#180600] dark:text-white/90 hover:bg-black/5 dark:hover:bg-white/[0.08]"
                >
                  <span>Plans & FAQ</span>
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

      {/* SECTION 1 — Immediate Compact Contact Header (Contact Form Renders Directly Above the Fold!) */}
      <div className="mx-auto max-w-[1340px] px-5 sm:px-8 lg:px-12 pt-2 sm:pt-3 pb-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#2A0B02]/[0.1] dark:border-white/[0.1] pb-4">
          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-[11px] font-mono-num uppercase tracking-[0.14em] text-[#574137] dark:text-white/60">
              <Globe size={15} weight="duotone" className="text-[#FF3D00] dark:text-[#FF8A1F] shrink-0" />
              <span>{deskState.statusText} · Founder & Onboarding Support</span>
            </p>
            <h1 className="font-flux-display text-[clamp(1.95rem,3.4vw,3rem)] font-semibold leading-[1] tracking-[-0.035em] text-[#180600] dark:text-white">
              Direct contact for real{' '}
              <em className="font-flux-italic font-normal text-[#FF3D00] dark:text-[#FF8A1F]">teachers</em>
            </h1>
          </div>

          {/* Right Single-Line Quick Proof + Direct WhatsApp Pill */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="flex" aria-hidden="true">
                {AVATAR_DOTS.map((dot, idx) => (
                  <i
                    key={idx}
                    className="w-6 h-6 rounded-full border-2 border-[#FCF7F3] dark:border-[#120400] first:ml-0 -ml-1.5"
                    style={{
                      background: `linear-gradient(140deg, ${dot.a}, ${dot.b})`,
                    }}
                  />
                ))}
              </div>
              <span className="grid text-[10px] leading-[1.25] text-[#574137] dark:text-white/60">
                <strong className="text-[11.5px] font-semibold text-[#180600] dark:text-white">Same-Day Setup</strong>
                {deskState.etaText}
              </span>
            </div>

            <a
              href={quickWhatsAppDirect}
              target="_blank"
              rel="noopener noreferrer"
              data-cursor="wa"
              data-cursor-label="WHATSAPP"
              className="flux-sweep min-h-[42px] inline-flex items-center gap-2 rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white px-4 py-2 text-xs font-semibold shadow-md whitespace-nowrap"
            >
              <WhatsappLogo size={15} weight="fill" className="shrink-0" />
              <span>{SUPPORT_PHONE_DISPLAY}</span>
            </a>
          </div>
        </div>
      </div>

      {/* SECTION 2 — Primary Above-the-Fold Contact Console (React Bits TiltedCard + AnimatedList + SpotlightCard Form) */}
      <main
        id="setup-desk"
        className="scroll-mt-8 mx-auto max-w-[1340px] px-4 sm:px-8 lg:px-12 pb-12"
      >
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* LEFT 5 COLS: React Bits TiltedCard (Interactive 3D Flip Contact Pass) + React Bits AnimatedList (Beveled Topic Selector) */}
          <div className="lg:col-span-5 min-w-0 space-y-5">
            {/* React Bits TiltedCard: 3D Glare Contact Pass (Click to Flip to Live Rates!) */}
            <div data-cursor="card" data-cursor-label="FLIP PASS">
              <TiltedCard
                containerWidth="100%"
                containerHeight={218}
                imageWidth="100%"
                imageHeight={218}
                radius={22}
                rotateAmplitude={9}
                scaleOnHover={1.015}
                glare={0.44}
                glareColor="#FF8A1F"
                gyroscope
                flipOnClick
                altText="BatchFlow Founder Direct Contact Pass — click to flip for transparent batch pricing"
                backContent={
                  <div
                    className="h-full w-full p-5 sm:p-6 flex flex-col justify-between text-white"
                    style={{
                      background: 'linear-gradient(145deg, #3A1305 0%, #160601 100%)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FF8A1F]">
                        Transparent Tiers · 0% UPI Cut
                      </span>
                      <span className="text-xs font-mono-num text-white/50">Click to return ↻</span>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 text-left">
                      {BATCH_SCALES.map((scale) => (
                        <div
                          key={scale.id}
                          className="rounded-xl border border-white/12 bg-black/25 p-2.5"
                        >
                          <span className="block text-[10px] font-mono-num text-white/55 uppercase">
                            {scale.planLabel.replace(' tier', '')}
                          </span>
                          <span className="block font-flux-display text-base font-semibold text-white mt-0.5">
                            ₹{scale.priceNumeric.toLocaleString('en-IN')}
                          </span>
                          <span className="block text-[10px] font-mono-num text-[#FF8A1F]">
                            {scale.shortLabel}
                          </span>
                        </div>
                      ))}
                    </div>

                    <p className="text-[11px] font-mono-num text-white/60">
                      9:00 AM – 9:00 PM IST · Same-day invite link & student PINs
                    </p>
                  </div>
                }
              >
                <div
                  className="h-full w-full p-5 sm:p-6 flex flex-col justify-between text-white"
                  style={{
                    background:
                      'radial-gradient(110% 100% at 95% 5%, rgba(255, 90, 20, 0.34) 0%, rgba(44, 15, 5, 0.94) 48%, #140501 100%)',
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[10.5px] font-mono-num uppercase tracking-[0.16em] text-[#FF8A1F]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                        <span>Direct Founder Desk</span>
                      </span>
                      <p className="mt-1 font-flux-display text-xl sm:text-2xl font-semibold tracking-[-0.02em]">
                        {SUPPORT_PHONE_DISPLAY}
                      </p>
                    </div>
                    <span className="text-sm font-mono-num text-white/45">*</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs font-mono-num text-white/80">
                    <span className="truncate">{SUPPORT_EMAIL}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        copyValue(SUPPORT_EMAIL, 'email', 'Founder email');
                      }}
                      className="rounded-md border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] text-white shrink-0 cursor-pointer"
                    >
                      {copiedKey === 'email' ? 'Copied ✓' : 'Copy'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/12">
                    <a
                      href={quickWhatsAppDirect}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] hover:bg-[#15803D] px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      <WhatsappLogo size={14} weight="fill" />
                      <span>WhatsApp Chat</span>
                    </a>
                    <span className="text-[11px] font-mono-num text-white/55">
                      Click pass to flip ↻
                    </span>
                  </div>
                </div>
              </TiltedCard>
            </div>

            {/* React Bits AnimatedList: Authentic Machined Beveled Topic Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-mono-num uppercase tracking-[0.15em] text-[#FF3D00] dark:text-[#FF8A1F]">
                  Select Inquiry Track
                </span>
                <span className="text-[11px] font-mono-num text-[#574137] dark:text-white/55">
                  ↑↓ or click
                </span>
              </div>

              <AnimatedList
                items={topicListItems}
                initialSelectedIndex={0}
                selectOnHover={false}
                enableArrowNavigation
                animation="pop"
                showGradients={false}
                displayScrollbar={false}
                frame
                theme={isDark ? 'dark' : 'light'}
                accentColor="#FF6A00"
                radius={22}
                gap={6}
                width="100%"
                maxHeight={360}
                style={emberListStyle}
                onItemSelect={(item) => {
                  if (item && typeof item === 'object' && item.id) {
                    setSelectedPresetId(String(item.id));
                  }
                }}
              />
            </div>
          </div>

          {/* RIGHT 7 COLS: React Bits SpotlightCard Composer — Ready to Type Immediately at y=0 */}
          <div className="lg:col-span-7 min-w-0">
            <SpotlightCard
              theme={isDark ? 'dark' : 'light'}
              shape="beam"
              spotlightColor="#FF8A1F"
              intensity={isDark ? 0.22 : 0.14}
              spotlightSize={360}
              borderGlow={0.95}
              proximity={110}
              flare
              grain={0.03}
              style={spotlightSurfaceStyle}
              data-cursor="card"
              className="min-w-0 w-full !p-5 sm:!p-6 backdrop-blur-2xl"
            >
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
                        <h2 className="mt-3 font-flux-display text-2xl font-semibold tracking-[-0.025em] text-[#180600] dark:text-white">
                          {submittedResult.emailDelivered
                            ? `Sent straight to founder desk for ${submittedResult.name}`
                            : `Saved under ${submittedResult.topic} for ${submittedResult.name}`}
                        </h2>
                      </div>
                      <CheckCircle size={30} weight="fill" className="text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
                    </div>

                    <p className="text-sm sm:text-base leading-relaxed text-[#3F2A21] dark:text-white/80 max-w-[60ch]">
                      {submittedResult.emailDelivered
                        ? `Delivered to ${submittedResult.recipientEmail}. Replies reach you at ${submittedResult.email} or +91 ${submittedResult.phone}.`
                        : `Ticket ${submittedResult.ticketId} is logged in Admin Inbox. You can also forward this exact summary on WhatsApp or Gmail right below.`}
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
                    className="space-y-3.5"
                  >
                    <BotProtectionFields
                      honeypot={honeypot}
                      onHoneypotChange={setHoneypot}
                      onBotTokenReady={setBotToken}
                    />

                    {/* Active Track + Form Headline */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A0B02]/[0.09] dark:border-white/[0.1] pb-3">
                      <div>
                        <span className="text-[10.5px] font-mono-num uppercase tracking-[0.15em] text-[#FF3D00] dark:text-[#FF8A1F]">
                          Track · {activePreset.topicValue}
                        </span>
                        <h2 className="mt-0.5 font-flux-display text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[#180600] dark:text-white">
                          Send your setup <em className="font-flux-italic font-normal">message</em>
                        </h2>
                      </div>

                      <span className="rounded-full border border-[#16A34A]/30 bg-[#16A34A]/[0.08] px-3 py-1 text-[10.5px] font-mono-num text-[#15803D] dark:text-[#4ADE80]">
                        {emailConfigured === false ? 'Inbox routing ready' : '10-digit WhatsApp verified'}
                      </span>
                    </div>

                    {/* Batch Student Capacity Selector Pill Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[#2A0B02]/[0.1] dark:border-white/[0.12] bg-black/[0.02] dark:bg-[#140501]/65 p-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-mono-num text-[#574137] dark:text-white/65 px-1">
                        <span>Plan:</span>
                        <span className="font-semibold text-[#180600] dark:text-white">
                          {activeScale.planLabel}
                        </span>
                        <span>·</span>
                        <Counter
                          value={activeScale.priceNumeric}
                          prefix="₹"
                          locale="en-IN"
                          fontSize={12}
                          fontWeight={600}
                          textColor={isDark ? '#FF8A1F' : '#FF3D00'}
                          tabular
                        />
                        <span>/mo</span>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="Student batch size selector"
                        data-cursor="detent"
                        className="inline-flex items-center gap-1 rounded-full p-1 bg-black/[0.04] dark:bg-white/[0.06]"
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
                              className={`relative min-h-[34px] whitespace-nowrap rounded-full px-3 py-1 text-xs font-mono-num font-medium transition-colors duration-200 cursor-pointer ${
                                active
                                  ? 'text-white dark:text-[#180600]'
                                  : 'text-[#574137] dark:text-white/70 hover:text-[#180600] dark:hover:text-white'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="composerScalePill"
                                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                                  className="absolute inset-0 rounded-full bg-[#FF3D00] dark:bg-white"
                                />
                              )}
                              <span className="relative z-10">{scale.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Input Grid Row 1 */}
                    <div className="grid gap-3.5 sm:grid-cols-2 min-w-0">
                      <div className="min-w-0 space-y-1">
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
                          className="w-full min-h-[42px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/90 dark:bg-[#140500]/80 px-3.5 py-2 text-sm text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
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
                          className="w-full min-h-[42px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/90 dark:bg-[#140500]/80 px-3.5 py-2 text-sm font-mono-num text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
                        />
                        {formErrors.phone && (
                          <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                            {formErrors.phone}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Input Grid Row 2 */}
                    <div className="grid gap-3.5 sm:grid-cols-2 min-w-0">
                      <div className="min-w-0 space-y-1">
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
                          className="w-full min-h-[42px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/90 dark:bg-[#140500]/80 px-3.5 py-2 text-sm text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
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
                          className="w-full min-h-[42px] rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/90 dark:bg-[#140500]/80 px-3.5 py-2 text-sm text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
                        />
                      </div>
                    </div>

                    {/* Batch Focus Pills */}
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
                              className={`flux-sweep min-h-[36px] inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F] ${
                                active
                                  ? 'border-[#FF3D00] dark:border-[#FF8A1F] bg-[#FF3D00]/12 dark:bg-[#FF8A1F]/18 text-[#B42B00] dark:text-[#FFB067]'
                                  : 'border-[#2A0B02]/12 dark:border-white/14 bg-white/75 dark:bg-white/[0.04] text-[#574137] dark:text-white/65 hover:text-[#180600] dark:hover:text-white'
                              }`}
                            >
                              {active && <Check size={12} weight="bold" className="shrink-0" />}
                              <span>{fmt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Message */}
                    <div className="space-y-1">
                      <label
                        htmlFor="contact-message"
                        className="block text-[11px] font-mono-num uppercase tracking-[0.12em] text-[#574137] dark:text-white/60"
                      >
                        Message *
                      </label>
                      <textarea
                        id="contact-message"
                        rows={2}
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
                        className="w-full rounded-xl border border-[#2A0B02]/[0.14] dark:border-white/[0.15] bg-white/90 dark:bg-[#140500]/80 p-3 text-sm leading-relaxed text-[#180600] dark:text-white placeholder:text-[#8A7165] dark:placeholder:text-white/35 outline-none focus-visible:border-[#FF3D00] dark:focus-visible:border-[#FF8A1F] focus-visible:ring-2 focus-visible:ring-[#FF8A1F]/25 transition-[border-color,box-shadow] duration-200"
                      />
                      {formErrors.message && (
                        <p role="alert" className="text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                          {formErrors.message}
                        </p>
                      )}
                    </div>

                    {/* Flame Gradient Submit Action */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#2A0B02]/[0.09] dark:border-white/[0.1] pt-3">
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
      </main>

      {/* SECTION 3 — Guided Onboarding Using Authentic React Bits Stepper (Replaces Generic Step Boxes!) */}
      <section
        id="workflow"
        className="scroll-mt-10 border-t border-[#2A0B02]/[0.08] dark:border-white/[0.08] mx-auto max-w-[1340px] px-4 sm:px-8 lg:px-12 py-14 sm:py-20"
      >
        <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FF3D00] dark:text-[#FF8A1F]">
              Onboarding Protocol
            </p>
            <h2 className="font-flux-display text-3xl sm:text-4xl font-semibold tracking-[-0.03em] leading-[1.08] text-[#180600] dark:text-white">
              Three steps from ticket to <em className="font-flux-italic font-normal">live</em> classes.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[#574137] dark:text-white/65 max-w-[44ch]">
              Step through what happens the moment your inquiry reaches our founder onboarding desk.
            </p>
          </div>

          <div className="lg:col-span-7 min-w-0">
            <Stepper
              theme={isDark ? 'dark' : 'light'}
              accentColor="#FF6A00"
              orientation="horizontal"
              indicator="numbers"
              transition="slide"
              linear={false}
              completedSteps={[1, 2, 3]}
              frame
              radius={24}
              width="100%"
              style={emberStepperStyle}
              backButtonText="Previous"
              nextButtonText="Next step"
              completeButtonText="Open form ↑"
              onFinalStepCompleted={() => focusDispatchConsole()}
            >
              <Step title="Founder Dispatch" description="Tracked Ticket">
                <div className="space-y-2 py-2">
                  <h3 className="font-flux-display text-lg sm:text-xl font-semibold text-[#180600] dark:text-white">
                    Every submission lands straight on the founder desk
                  </h3>
                  <p className="text-sm leading-relaxed text-[#574137] dark:text-white/70">
                    Your inquiry receives a reference ticket ID, routes directly to <span className="font-mono-num font-medium">{SUPPORT_EMAIL}</span> and the Admin Inbox, and prepares an instant WhatsApp summary.
                  </p>
                </div>
              </Step>

              <Step title="Batch Calibration" description="Slots & Import">
                <div className="space-y-2 py-2">
                  <h3 className="font-flux-display text-lg sm:text-xl font-semibold text-[#180600] dark:text-white">
                    Standards, timings, and registers verified by a human
                  </h3>
                  <p className="text-sm leading-relaxed text-[#574137] dark:text-white/70">
                    We align your classes (KG–10th, 11th & 12th, JEE/NEET), Morning and Evening sessions, Excel/paper student roster import, and recommended capacity tier.
                  </p>
                </div>
              </Step>

              <Step title="Same-Day Live" description="0% UPI Fees">
                <div className="space-y-2 py-2">
                  <h3 className="font-flux-display text-lg sm:text-xl font-semibold text-[#180600] dark:text-white">
                    Workspace launches live the same day in IST
                  </h3>
                  <p className="text-sm leading-relaxed text-[#574137] dark:text-white/70">
                    Receive your custom class link, parent invite code, and student 4-digit PINs—with direct zero-commission UPI QR fee tracking enabled immediately.
                  </p>
                </div>
              </Step>
            </Stepper>
          </div>
        </div>
      </section>

      {/* SECTION 4 — Interactive Plans & Promises Using Authentic React Bits MagicBento */}
      <section
        id="plans-bento"
        className="scroll-mt-10 border-t border-[#2A0B02]/[0.08] dark:border-white/[0.08] mx-auto max-w-[1340px] px-4 sm:px-8 lg:px-12 py-14 sm:py-20 space-y-8"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FF3D00] dark:text-[#FF8A1F]">
              Capacity & Guarantees
            </p>
            <h2 className="mt-1.5 font-flux-display text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#180600] dark:text-white">
              Click any plan to preload your <em className="font-flux-italic font-normal">setup</em>.
            </h2>
          </div>
          <span className="text-xs font-mono-num text-[#574137] dark:text-white/55">
            Free ₹0 · Pro ₹999 · Institute ₹2,999
          </span>
        </div>

        <MagicBento
          items={bentoItems}
          columns={3}
          rowHeight={224}
          gap={14}
          radius={22}
          theme={isDark ? 'dark' : 'light'}
          glowColor="255, 115, 29"
          enableSpotlight
          enableBorderGlow
          enableStars
          particleCount={10}
          enableTilt
          enableMagnetism
          clickEffect
          style={emberBentoStyle}
        />
      </section>

      {/* SECTION 5 — Editorial Split Answers (Pure Hairline Architecture — Zero AI Box Grid) */}
      <section
        id="faq"
        className="scroll-mt-10 border-t border-[#2A0B02]/[0.08] dark:border-white/[0.08] mx-auto max-w-[1340px] px-4 sm:px-8 lg:px-12 py-14 sm:py-20"
      >
        <div className="grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-8 space-y-5">
            <div className="space-y-2.5">
              <p className="text-[11px] font-mono-num uppercase tracking-[0.16em] text-[#FF3D00] dark:text-[#FF8A1F]">
                Questions & Portals
              </p>
              <h2 className="font-flux-display text-3xl font-semibold tracking-[-0.03em] leading-[1.1] text-[#180600] dark:text-white">
                Clear answers before you <em className="font-flux-italic font-normal">launch</em>.
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-[#574137] dark:text-white/65 max-w-[40ch]">
                Need an existing account instead? Jump directly to Tutor, Parent, or Student portals below.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <GlareHover
                variant="streak"
                mode="hover"
                borderRadius="999px"
                glareColor="#FF8A1F"
                borderColor="transparent"
              >
                <Link
                  href="/login"
                  data-cursor="cta"
                  className="inline-flex items-center gap-2 rounded-full border border-[#2A0B02]/15 dark:border-white/16 bg-white/85 dark:bg-white/[0.06] px-4 py-2.5 text-xs font-mono-num font-semibold text-[#180600] dark:text-white"
                >
                  <span>Tutor & Parent Login</span>
                  <ArrowRight size={13} />
                </Link>
              </GlareHover>

              <GlareHover
                variant="streak"
                mode="hover"
                borderRadius="999px"
                glareColor="#FF8A1F"
                borderColor="transparent"
              >
                <Link
                  href="/student-login"
                  data-cursor="cta"
                  className="inline-flex items-center gap-2 rounded-full border border-[#2A0B02]/15 dark:border-white/16 bg-white/85 dark:bg-white/[0.06] px-4 py-2.5 text-xs font-mono-num font-semibold text-[#180600] dark:text-white"
                >
                  <span>Student PIN Login</span>
                  <ArrowRight size={13} />
                </Link>
              </GlareHover>
            </div>
          </div>

          <div className="lg:col-span-7 divide-y divide-[#2A0B02]/[0.1] dark:divide-white/[0.1] border-y border-[#2A0B02]/[0.1] dark:border-white/[0.1]">
            {CONTACT_FAQS.map((item, idx) => {
              const open = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenFaqIdx(open ? null : idx)}
                    className="w-full min-h-[58px] py-4 flex items-center justify-between gap-4 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A1F]"
                  >
                    <span className="font-flux-display text-base sm:text-lg font-medium tracking-[-0.015em] text-[#180600] dark:text-white">
                      {item.q}
                    </span>
                    <CaretDown
                      size={17}
                      className={`shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        open ? 'rotate-180 text-[#FF3D00] dark:text-[#FF8A1F]' : 'text-[#574137] dark:text-white/55'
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
                        className="pb-5 pr-6"
                      >
                        <p className="text-sm sm:text-base leading-relaxed text-[#574137] dark:text-white/70 max-w-[64ch]">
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

      {/* Minimal Architectural Footer */}
      <footer className="border-t border-[#2A0B02]/[0.08] dark:border-white/[0.09] mx-auto max-w-[1340px] px-5 sm:px-8 lg:px-12 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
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

      {/* Privacy & Terms Accessible Dialog */}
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
