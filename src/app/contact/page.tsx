'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BlurText, ClickSpark, Magnet, SpotlightCard } from '@/components/reactbits';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';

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

const CONTACT_FAQS = [
  {
    q: 'Does BatchFlow charge any commission on UPI student fees?',
    a: 'Zero! Parents scan your direct UPI ID/QR code and money lands straight in your bank account with ₹0 payment gateway commission.',
  },
  {
    q: 'Can our institute migrate existing KG–10th or 11th–12th batches cleanly?',
    a: 'Yes. Create your workspace in 60 seconds, customize your levels or courses and Morning/Evening sessions, and our team helps bulk-prepare your setup on Pro or Institute tiers.',
  },
  {
    q: 'How fast does WhatsApp or Email onboarding support respond?',
    a: 'Messages submitted here or sent directly on WhatsApp (+91 88796 06491) are typically answered the same day between 9 AM and 9 PM IST.',
  },
];

const SUPPORT_STEPS = [
  {
    step: '01',
    title: 'Instant Ticket & Inbox Dispatch',
    desc: 'Validated inquiry routes straight to zariwalafaisal@gmail.com and the BatchFlow Admin Inbox.',
  },
  {
    step: '02',
    title: 'Personal Founder & Ops Review',
    desc: 'Real help from our team on custom classes, Pro/Center upgrades, or parent portal access.',
  },
  {
    step: '03',
    title: 'Same-Day Workspace Launch',
    desc: 'Get Morning/Evening batches, Cash + UPI ledgers, and automated receipts live fast.',
  },
];

export default function ContactPage() {
  const { theme } = useTheme();
  const spotlightTheme = theme === 'dark' ? 'dark' : 'light';
  const spotlightTint = theme === 'dark' ? 'rgba(59, 130, 246, 0.16)' : 'rgba(29, 78, 216, 0.08)';
  const { ready, currentUser } = useClassora();
  const isAuthenticatedUser = ready && Boolean(currentUser);
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  // Form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('New Coaching Class Onboarding');
  const [instituteName, setInstituteName] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [submittedResult, setSubmittedResult] = useState<SubmittedContactResult | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [copiedEmail, setCopiedEmail] = useState(false);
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

  const scrollToSection = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText('zariwalafaisal@gmail.com');
      setCopiedEmail(true);
      toast.success('Copied zariwalafaisal@gmail.com');
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      toast.info('Email: zariwalafaisal@gmail.com');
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

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: sanitizePhoneInput(phone),
          email: email.trim(),
          topic,
          instituteName: instituteName.trim(),
          message: message.trim(),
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
        toast.error(data?.error || 'Could not send message. Please try again.');
        setSubmitting(false);
        return;
      }

      const nextResult: SubmittedContactResult = {
        ticketId: data.ticketId,
        name: name.trim(),
        phone: sanitizePhoneInput(phone),
        email: email.trim(),
        topic,
        instituteName: instituteName.trim(),
        message: message.trim(),
        emailDelivered: Boolean(data.emailDelivered),
        savedToDb: Boolean(data.savedToDb),
        recipientEmail: data.recipientEmail || 'zariwalafaisal@gmail.com',
      };

      setSubmittedResult(nextResult);

      if (nextResult.emailDelivered) {
        try {
          confetti({ particleCount: 55, spread: 55, origin: { y: 0.7 } });
        } catch {
          // Ignore confetti errors
        }
        toast.success(`Message sent to ${nextResult.recipientEmail}! (${nextResult.ticketId})`);
      } else if (nextResult.savedToDb) {
        toast.success(`Saved to Admin Inbox (${nextResult.ticketId}). Use direct Gmail/WhatsApp below too!`);
      } else {
        toast.info(`Message ready (${nextResult.ticketId}) — click Send via Gmail or WhatsApp below!`);
      }
    } catch {
      toast.error('Network error while sending message. Please try again or use WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildWhatsAppTicketLink = (t: SubmittedContactResult) => {
    const lines = [
      `*BatchFlow Contact Request (${t.ticketId})*`,
      `Name: ${t.name}`,
      `WhatsApp: +91 ${t.phone}`,
      `Email: ${t.email}`,
      `Topic: ${t.topic}`,
      t.instituteName ? `Institute: ${t.instituteName}` : null,
      `Message: ${t.message}`,
    ]
      .filter(Boolean)
      .join('\n');
    return `https://wa.me/918879606491?text=${encodeURIComponent(lines)}`;
  };

  const buildGmailComposeLink = (t: SubmittedContactResult) => {
    const subject = `[${t.ticketId}] ${t.topic} — ${t.name}`;
    const body = [
      `Name: ${t.name}`,
      `WhatsApp / Mobile: +91 ${t.phone}`,
      `Reply Email: ${t.email}`,
      t.instituteName ? `Class / Institute: ${t.instituteName}` : null,
      ``,
      `Message:`,
      t.message,
    ]
      .filter((line) => line !== null)
      .join('\n');
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(t.recipientEmail)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const buildMailtoLink = (t: SubmittedContactResult) => {
    const subject = `[${t.ticketId}] ${t.topic} — ${t.name}`;
    const body = `Name: ${t.name}\nPhone: +91 ${t.phone}\nEmail: ${t.email}${t.instituteName ? `\nInstitute: ${t.instituteName}` : ''}\n\n${t.message}`;
    return `mailto:${t.recipientEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] text-[#09090B] dark:text-zinc-50">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-[#E4E4E7] dark:border-white/[0.08] bg-white/90 dark:bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3.5 sm:px-6 py-2.5">
          <Link href="/" className="shrink-0">
            <ClassoraLogo size="sm" subtitle="Tuition & Coaching OS" hideSubtitleOnMobile />
          </Link>

          <nav className="hidden md:flex items-center gap-1 rounded-full border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-[#121215] p-1 text-xs font-semibold">
            <Link
              href="/"
              className="rounded-full px-3.5 py-1.5 text-[#52525B] dark:text-zinc-300 hover:text-[#09090B] dark:hover:text-white transition-colors"
            >
              Home
            </Link>
            <button
              type="button"
              onClick={() => scrollToSection('contact-channels')}
              className="rounded-full px-3.5 py-1.5 text-[#52525B] dark:text-zinc-300 hover:text-[#09090B] dark:hover:text-white transition-colors cursor-pointer"
            >
              Channels
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('contact-form')}
              className="rounded-full px-3.5 py-1.5 text-[#52525B] dark:text-zinc-300 hover:text-[#09090B] dark:hover:text-white transition-colors cursor-pointer"
            >
              Message Form
            </button>
            <span className="rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6] px-3.5 py-1.5 text-white shadow-xs">
              Contact Us
            </span>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <Link
              href={isAuthenticatedUser ? dashboardHref : '/register'}
              className="inline-flex items-center gap-1 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm whitespace-nowrap"
            >
              <span>{isAuthenticatedUser ? 'Dashboard' : 'Start Free'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Clean Editorial Header */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4 max-w-3xl"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#52525B] dark:text-zinc-400 hover:text-[#1D4ED8]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-3 py-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-sky-300">
              <Sparkles className="h-3.5 w-3.5" />
              BatchFlow Support &amp; Onboarding
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.1] text-[#09090B] dark:text-white">
            <BlurText
              as="span"
              text="Questions, custom plans, or coaching setup?"
              delay={0.04}
            />{' '}
            <span className="text-[#1D4ED8] dark:text-[#3B82F6]">Talk to us directly.</span>
          </h1>

          <p className="text-sm sm:text-base text-[#52525B] dark:text-zinc-300 leading-relaxed">
            Whether you teach a solo KG–10th batch or run a multi-stream JEE, NEET, or Degree coaching academy, reach our team directly for onboarding, Pro/Center plans, or parent &amp; student access support.
          </p>
        </motion.section>

        {/* Clean Asymmetric 2-Column Workspace */}
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          {/* Left 5 Columns — Direct Channels & Support Flow */}
          <motion.div
            id="contact-channels"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5 space-y-4 scroll-mt-24"
          >
            <SpotlightCard
              theme={spotlightTheme}
              proximity={80}
              ambient={true}
              spotlightColor={spotlightTint}
              className="!p-5 sm:!p-6 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 text-[#16A34A]">
                  <WhatsAppIcon className="h-5 w-5" />
                </div>
                <span className="rounded-full bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-2.5 py-0.5 text-[10px] font-semibold text-[#059669] dark:text-emerald-300">
                  Fastest Reply
                </span>
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#09090B] dark:text-white">
                  WhatsApp Priority Desk
                </h2>
                <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                  Instant quotes for Pro &amp; Center limits, custom level setup, or workspace reactivation.
                </p>
              </div>
              <p className="font-mono-num text-sm font-bold text-[#09090B] dark:text-white">
                +91 88796 06491
              </p>
              <a
                href={`https://wa.me/918879606491?text=${encodeURIComponent(
                  'Hello BatchFlow Support, I have a question regarding BatchFlow.'
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors"
              >
                <WhatsAppIcon className="h-3.5 w-3.5" />
                Chat on WhatsApp →
              </a>
            </SpotlightCard>

            <SpotlightCard
              theme={spotlightTheme}
              proximity={80}
              ambient={true}
              spotlightColor={spotlightTint}
              className="!p-5 sm:!p-6 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] space-y-3"
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 text-[#1D4ED8] dark:text-sky-300">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#09090B] dark:text-white">
                  Direct Founder Email
                </h2>
                <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                  For institute onboarding, bulk student setup, billing invoices, and custom domains.
                </p>
              </div>
              <p className="font-mono-num text-xs sm:text-sm font-bold text-[#09090B] dark:text-white break-all">
                zariwalafaisal@gmail.com
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                <a
                  href="mailto:zariwalafaisal@gmail.com?subject=BatchFlow%20Inquiry"
                  className="text-[#1D4ED8] dark:text-[#3B82F6] hover:underline"
                >
                  Send Email →
                </a>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-white/10 px-2.5 py-1 text-[#52525B] dark:text-zinc-300 hover:text-[#09090B] dark:hover:text-white cursor-pointer"
                >
                  <Copy className="h-3 w-3" /> {copiedEmail ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </SpotlightCard>

            {/* Useful 3-Step Support SLA Card */}
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 sm:p-6 shadow-editorial space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#09090B] dark:text-white">
                  How Support Works
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#059669]">
                  <Clock className="h-3.5 w-3.5" /> 9 AM – 9 PM IST
                </span>
              </div>

              <div className="space-y-3">
                {SUPPORT_STEPS.map((item) => (
                  <div key={item.step} className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 font-mono-num text-[10px] font-bold text-[#1D4ED8] dark:text-sky-300">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#09090B] dark:text-white">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[#52525B] dark:text-zinc-400 leading-relaxed mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-[#E4E4E7] dark:border-white/[0.08] flex items-center gap-2 text-[11px] text-[#52525B] dark:text-zinc-400">
                <Building2 className="h-3.5 w-3.5 text-[#1D4ED8] shrink-0" />
                <span>200+ students? Ask for a custom Center tier quota.</span>
              </div>
            </div>
          </motion.div>

          {/* Right 7 Columns — Front-and-Center Message Form + FAQ */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7 space-y-6"
          >
            <SpotlightCard
              id="contact-form"
              theme={spotlightTheme}
              proximity={90}
              ambient={true}
              spotlightColor={spotlightTint}
              className="!p-6 sm:!p-8 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] scroll-mt-24 overflow-visible"
            >
              <AnimatePresence mode="wait">
                {submittedResult ? (
                  <motion.div
                    key="submitted-panel"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.25 }}
                    className="py-4 text-center space-y-5"
                  >
                    <div
                      className={`mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl border ${
                        submittedResult.emailDelivered
                          ? 'bg-[#ECFDF5] dark:bg-emerald-950/60 border-[#A7F3D0] text-[#059669]'
                          : 'bg-[#F0F9FF] dark:bg-sky-950/60 border-[#BAE6FD] text-[#1D4ED8]'
                      }`}
                    >
                      <CheckCircle2 className="h-6 w-6" />
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-mono-num font-bold text-[#1D4ED8] dark:text-[#60A5FA] uppercase tracking-wider">
                        Ticket {submittedResult.ticketId}
                      </p>
                      <h2 className="text-xl sm:text-2xl font-bold text-[#09090B] dark:text-white">
                        {submittedResult.emailDelivered
                          ? `Email delivered, ${submittedResult.name}!`
                          : submittedResult.savedToDb
                            ? `Saved in BatchFlow Inbox, ${submittedResult.name}!`
                            : `Inquiry formatted & ready, ${submittedResult.name}!`}
                      </h2>
                      <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400 max-w-lg mx-auto leading-relaxed">
                        {submittedResult.emailDelivered ? (
                          <>
                            Your message on <strong>{submittedResult.topic}</strong> has been emailed directly to{' '}
                            <strong className="font-mono-num">{submittedResult.recipientEmail}</strong>. We&apos;ll reply to{' '}
                            <strong className="font-mono-num">{submittedResult.email}</strong> or{' '}
                            <strong className="font-mono-num">+91 {submittedResult.phone}</strong>.
                          </>
                        ) : (
                          <>
                            {submittedResult.savedToDb
                              ? `Logged in BatchFlow Admin Inbox for ${submittedResult.topic}. Automatic email forwarding is currently waiting on server SMTP/Resend credentials — tap Gmail or WhatsApp below to dispatch your message immediately:`
                              : `Automatic server email forwarding isn't enabled on this deployment yet. Click Gmail or WhatsApp below to send your pre-filled ${submittedResult.ticketId} message in one tap:`}
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      <a
                        href={buildGmailComposeLink(submittedResult)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-sm ${
                          submittedResult.emailDelivered
                            ? 'border border-[#E4E4E7] dark:border-white/10 hover:bg-[#F9F9FB] dark:hover:bg-zinc-900'
                            : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] text-white'
                        }`}
                      >
                        <Mail className="h-4 w-4" />
                        Send via Gmail Web →
                      </a>

                      <a
                        href={buildWhatsAppTicketLink(submittedResult)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm"
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                        Send Directly on WhatsApp →
                      </a>

                      <a
                        href={buildMailtoLink(submittedResult)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[#F9F9FB] dark:hover:bg-zinc-900"
                      >
                        Open Email App
                      </a>
                    </div>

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
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#52525B] hover:text-[#1D4ED8] cursor-pointer pt-2"
                    >
                      Send Another Inquiry
                    </button>
                  </motion.div>
                ) : (
                  <motion.form
                    key="form-panel"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onSubmit={handleSubmit}
                    className="space-y-4"
                  >
                    <BotProtectionFields
                      honeypot={honeypot}
                      onHoneypotChange={setHoneypot}
                      onBotTokenReady={setBotToken}
                    />
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-[#3B82F6]">
                          Send a Message
                        </span>
                        <h2 className="text-2xl font-bold text-[#09090B] dark:text-white">
                          Tell us about your coaching class
                        </h2>
                      </div>

                      {emailConfigured !== null && (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                            emailConfigured
                              ? 'bg-[#ECFDF5] dark:bg-emerald-950/60 border-[#A7F3D0] dark:border-emerald-800 text-[#059669] dark:text-emerald-300'
                              : 'bg-[#F0F9FF] dark:bg-sky-950/60 border-[#BAE6FD] dark:border-sky-800 text-[#1D4ED8] dark:text-sky-300'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              emailConfigured ? 'bg-[#059669]' : 'bg-[#1D4ED8]'
                            }`}
                          />
                          {emailConfigured
                            ? 'Emails direct to zariwalafaisal@gmail.com'
                            : 'Admin Inbox + Instant Gmail/WhatsApp'}
                        </span>
                      )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold mb-1">Your Full Name *</label>
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g., Faisal Zariwala"
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold">WhatsApp / Mobile *</label>
                          <span
                            className={`text-[10px] font-mono-num font-semibold ${
                              phone.length === 10
                                ? 'text-[#059669]'
                                : phone.length > 0
                                  ? 'text-[#B45309]'
                                  : 'text-[#52525B]'
                            }`}
                          >
                            {phone.length}/10 digits
                          </span>
                        </div>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          required
                          value={phone}
                          onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                          placeholder="10-digit WhatsApp number"
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold mb-1">Email Address *</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1">Topic / Request</label>
                        <select
                          value={topic}
                          onChange={(e) => setTopic(e.target.value)}
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                        >
                          <option value="New Coaching Class Onboarding">New Coaching Class Onboarding</option>
                          <option value="Pro / Institute Plan Upgrade">Pro / Institute Plan Upgrade</option>
                          <option value="Technical Support">Technical Support</option>
                          <option value="Parent / Student Access Help">Parent / Student Access Help</option>
                          <option value="General Partnership">General Partnership</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Tuition / Institute Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={instituteName}
                        onChange={(e) => setInstituteName(e.target.value)}
                        placeholder="e.g., Apex Coaching Classes"
                        className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Message *</label>
                      <textarea
                        rows={4}
                        required
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Share student count, standards/batches (KG–10th, 11th–12th, NEET, College), or any question..."
                        className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-[#52525B] dark:text-zinc-400">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                        Isolated &amp; spam-free founder support
                      </span>

                      <Magnet>
                        <ClickSpark sparkColor={['#1D4ED8', '#93C5FD']}>
                          <button
                            type="submit"
                            disabled={submitting}
                            className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                          >
                            {submitting ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Send className="h-4 w-4" />
                            )}
                            {submitting ? 'Sending...' : 'Send Message'}
                          </button>
                        </ClickSpark>
                      </Magnet>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </SpotlightCard>

            {/* Clean Smooth FAQ Accordion */}
            <div className="space-y-2.5">
              <h2 className="text-base font-semibold text-[#09090B] dark:text-white flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#1D4ED8]" /> Quick Answers
              </h2>
              {CONTACT_FAQS.map((item, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div
                    key={item.q}
                    className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#52525B] transition-transform duration-200 ${
                          open ? 'rotate-180 text-[#1D4ED8]' : ''
                        }`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                          className="overflow-hidden"
                        >
                          <p className="px-4 pb-3.5 text-xs text-[#52525B] dark:text-zinc-400 leading-relaxed">
                            {item.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
