'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import confetti from 'canvas-confetti';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { Contact3DScene } from '@/components/contact/Contact3DScene';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { ClickSpark, Magnet } from '@/components/reactbits';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';

gsap.registerPlugin(ScrollTrigger);

interface StoredContactTicket {
  id: string;
  name: string;
  phone: string;
  email: string;
  topic: string;
  instituteName: string;
  message: string;
  createdAt: string;
}

const CONTACT_HISTORY_KEY = 'batchflow_contact_requests_v1';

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

export default function ContactPage() {
  const { theme } = useTheme();
  const { ready, currentUser, mode } = useClassora();
  const isAuthenticatedUser = ready && Boolean(currentUser) && mode !== 'demo';
  const dashboardHref = isAuthenticatedUser ? getDashboardPathForRole(currentUser?.role) : '/tutor';

  const pageRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<number>(0);
  const lenisRef = useRef<Lenis | null>(null);
  const [scrollStageLabel, setScrollStageLabel] = useState('01 · Connect & Architecture');

  // Form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('New Coaching Class Onboarding');
  const [instituteName, setInstituteName] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<StoredContactTicket | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Initialize Lenis smooth scroll synchronized cleanly with GSAP ScrollTrigger + 3D progress
  useEffect(() => {
    const lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      autoRaf: false,
      respectReducedMotion: true,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', ScrollTrigger.update);

    const tickerTick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tickerTick);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      // Master ScrollTrigger driving Three.js 3D scene transformation smoothly from top to bottom
      if (pageRef.current) {
        ScrollTrigger.create({
          trigger: pageRef.current,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.4,
          onUpdate: (self) => {
            progressRef.current = self.progress;
            if (self.progress < 0.33) {
              setScrollStageLabel('01 · Connect & Architecture');
            } else if (self.progress < 0.68) {
              setScrollStageLabel('02 · Channels & Institute Setup');
            } else {
              setScrollStageLabel('03 · Direct Message & FAQ');
            }
          },
        });
      }

      // Choreographed GSAP ScrollTrigger reveals for sections & cards
      const revealEls = gsap.utils.toArray<HTMLElement>('.gsap-contact-reveal');
      revealEls.forEach((el) => {
        gsap.fromTo(
          el,
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.65,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: el,
              start: 'top 92%',
              once: true,
            },
          }
        );
      });
    }, pageRef);

    return () => {
      ctx.revert();
      gsap.ticker.remove(tickerTick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const scrollToSection = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -76 });
    } else {
      target.scrollIntoView({ behavior: 'smooth' });
    }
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

  const handleSubmit = (e: React.FormEvent) => {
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
    const ticket: StoredContactTicket = {
      id: `BF-MSG-${Math.floor(1000 + Math.random() * 9000)}`,
      name: name.trim(),
      phone: sanitizePhoneInput(phone),
      email: email.trim(),
      topic,
      instituteName: instituteName.trim(),
      message: message.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      const existing = JSON.parse(window.localStorage.getItem(CONTACT_HISTORY_KEY) || '[]');
      const next = Array.isArray(existing) ? [ticket, ...existing].slice(0, 20) : [ticket];
      window.localStorage.setItem(CONTACT_HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }

    setSubmitting(false);
    setSubmittedTicket(ticket);
    try {
      confetti({ particleCount: 60, spread: 55, origin: { y: 0.7 } });
    } catch {
      // Ignore
    }
    toast.success(`Inquiry logged (${ticket.id})! You can also send directly on WhatsApp below.`);
  };

  const buildWhatsAppTicketLink = (t: StoredContactTicket) => {
    const lines = [
      `*BatchFlow Contact Request (${t.id})*`,
      `Name: ${t.name}`,
      `WhatsApp: ${t.phone}`,
      `Email: ${t.email}`,
      `Topic: ${t.topic}`,
      t.instituteName ? `Institute: ${t.instituteName}` : null,
      `Message: ${t.message}`,
    ]
      .filter(Boolean)
      .join('\n');
    return `https://wa.me/918879606491?text=${encodeURIComponent(lines)}`;
  };

  return (
    <div
      ref={pageRef}
      className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] text-[#09090B] dark:text-zinc-50"
    >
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

      {/* Main Split Scrollable Workspace + Sticky 3D Three.js Stage */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10 sm:py-14">
        <div className="grid gap-10 lg:grid-cols-12 items-start">
          {/* Left 7 Columns — Lenis + GSAP ScrollTrigger Story Sections */}
          <div className="lg:col-span-7 space-y-16">
            {/* Section 1: Hero */}
            <section id="contact-top" className="space-y-5">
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
                Questions, custom plans, or coaching setup?{' '}
                <span className="text-[#1D4ED8] dark:text-[#3B82F6]">Talk to us directly.</span>
              </h1>

              <p className="text-sm sm:text-base text-[#52525B] dark:text-zinc-300 leading-relaxed max-w-2xl">
                Whether you run a solo KG–10th home tuition or a multi-stream JEE/NEET/College coaching academy, reach our founder team directly for setup assistance, Pro/Institute upgrades, or parent portal support.
              </p>

              {/* Inline Mobile/Tablet 3D Stage preview (rendered above channels on smaller viewports) */}
              <div className="lg:hidden">
                <Contact3DScene
                  theme={theme === 'dark' ? 'dark' : 'light'}
                  progressRef={progressRef}
                  className="h-[300px] sm:h-[360px] w-full"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Magnet>
                  <ClickSpark sparkColor={['#1D4ED8', '#93C5FD']}>
                    <button
                      type="button"
                      onClick={() => scrollToSection('contact-form')}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-5 py-3 text-sm font-semibold text-white shadow-sm cursor-pointer"
                    >
                      <Send className="h-4 w-4" />
                      Write to Us
                    </button>
                  </ClickSpark>
                </Magnet>

                <a
                  href={`https://wa.me/918879606491?text=${encodeURIComponent(
                    'Hi BatchFlow team! I would like help setting up / learning more about BatchFlow for our classes.'
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  Chat on WhatsApp
                </a>
              </div>
            </section>

            {/* Section 2: Direct Channels & Capabilities */}
            <section id="contact-channels" className="space-y-5 scroll-mt-24">
              <div className="gsap-contact-reveal space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-[#3B82F6]">
                  02 · Direct Support Channels
                </span>
                <h2 className="text-2xl font-bold text-[#09090B] dark:text-white">
                  Zero bots, direct founder &amp; onboarding help
                </h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="gsap-contact-reveal rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-3">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 text-[#16A34A]">
                    <WhatsAppIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold">WhatsApp Priority Desk</h3>
                    <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                      Fastest way for Pro/Institute quotes, custom seat limits, or suspended account reactivation.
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
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16A34A] hover:underline"
                  >
                    Open WhatsApp Chat →
                  </a>
                </div>

                <div className="gsap-contact-reveal rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-3">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 text-[#1D4ED8] dark:text-sky-300">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-semibold">Email Support</h3>
                    <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                      For college/institute MoUs, bulk student import guidance, and billing invoices.
                    </p>
                  </div>
                  <p className="font-mono-num text-xs sm:text-sm font-bold text-[#09090B] dark:text-white break-all">
                    zariwalafaisal@gmail.com
                  </p>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <a
                      href="mailto:zariwalafaisal@gmail.com?subject=BatchFlow%20Inquiry"
                      className="text-[#1D4ED8] dark:text-[#3B82F6] hover:underline"
                    >
                      Send Email →
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyEmail}
                      className="inline-flex items-center gap-1 text-[#52525B] hover:text-[#09090B] dark:hover:text-white cursor-pointer"
                    >
                      <Copy className="h-3 w-3" /> {copiedEmail ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </div>

                <div className="gsap-contact-reveal rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-2">
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F9F9FB] dark:bg-zinc-800 text-[#1D4ED8]">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-semibold">Institute Custom Limits</h3>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400">
                    Teaching 200+ students across Science, Commerce, JEE/NEET or Degree? Ask for Center tier setup.
                  </p>
                </div>

                <div className="gsap-contact-reveal rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-2">
                  <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F9F9FB] dark:bg-zinc-800 text-[#059669]">
                    <Clock className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-semibold">Support Hours (IST)</h3>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400">
                    Mon – Sat · 9:00 AM to 9:00 PM IST. Same-day turnaround for active coaching classes.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 3: Direct Message Form + FAQ */}
            <section id="contact-form" className="space-y-6 scroll-mt-24">
              <div className="gsap-contact-reveal rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 sm:p-8 shadow-editorial">
                {submittedTicket ? (
                  <div className="py-6 text-center space-y-4">
                    <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] text-[#059669]">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-xs font-mono-num font-bold text-[#1D4ED8] uppercase tracking-wider">
                        Ticket {submittedTicket.id}
                      </p>
                      <h3 className="text-xl font-bold text-[#09090B] dark:text-white mt-1">
                        Thank you, {submittedTicket.name}!
                      </h3>
                      <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400 mt-1 max-w-md mx-auto">
                        Your inquiry for <strong>{submittedTicket.topic}</strong> is saved. Send it directly on WhatsApp or Email below for immediate reply:
                      </p>
                    </div>

                    <div className="flex flex-wrap justify-center gap-3 pt-2">
                      <a
                        href={buildWhatsAppTicketLink(submittedTicket)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm"
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                        Send Directly on WhatsApp →
                      </a>
                      <a
                        href={`mailto:zariwalafaisal@gmail.com?subject=${encodeURIComponent(
                          `[${submittedTicket.id}] ${submittedTicket.topic}`
                        )}&body=${encodeURIComponent(
                          `Name: ${submittedTicket.name}\nPhone: ${submittedTicket.phone}\nInstitute: ${submittedTicket.instituteName}\n\n${submittedTicket.message}`
                        )}`}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2.5 text-xs sm:text-sm font-semibold"
                      >
                        <Mail className="h-4 w-4 text-[#1D4ED8]" />
                        Open in Email App
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmittedTicket(null);
                          setName('');
                          setPhone('');
                          setEmail('');
                          setInstituteName('');
                          setMessage('');
                        }}
                        className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2.5 text-xs font-semibold cursor-pointer"
                      >
                        Send Another Inquiry
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-[#3B82F6]">
                        03 · Send a Message
                      </span>
                      <h2 className="text-2xl font-bold text-[#09090B] dark:text-white">
                        Tell us about your coaching class
                      </h2>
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
                        placeholder="e.g., BrightSpark Tuition or Vertex Scholars"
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
                        Isolated &amp; spam-free direct founder support
                      </span>

                      <Magnet>
                        <ClickSpark sparkColor={['#1D4ED8', '#93C5FD']}>
                          <button
                            type="submit"
                            disabled={submitting}
                            className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white shadow-sm cursor-pointer"
                          >
                            <Send className="h-4 w-4" />
                            {submitting ? 'Sending...' : 'Send Message'}
                          </button>
                        </ClickSpark>
                      </Magnet>
                    </div>
                  </form>
                )}
              </div>

              {/* Clean FAQ Accordion */}
              <div className="gsap-contact-reveal space-y-2.5">
                <h3 className="text-base font-semibold text-[#09090B] dark:text-white flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-[#1D4ED8]" /> Quick Answers
                </h3>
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
                          className={`h-4 w-4 shrink-0 text-[#52525B] transition-transform ${
                            open ? 'rotate-180 text-[#1D4ED8]' : ''
                          }`}
                        />
                      </button>
                      {open && (
                        <p className="px-4 pb-3.5 text-xs text-[#52525B] dark:text-zinc-400 leading-relaxed">
                          {item.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right 5 Columns — Sticky Three.js 3D Stage (Desktop) */}
          <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-24 space-y-3">
            <Contact3DScene
              theme={theme === 'dark' ? 'dark' : 'light'}
              progressRef={progressRef}
              className="h-[520px] w-full"
            />
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 flex items-center justify-between text-xs shadow-xs">
              <span className="font-semibold text-[#09090B] dark:text-white">
                {scrollStageLabel}
              </span>
              <span className="font-mono-num text-[#1D4ED8] dark:text-[#60A5FA] font-semibold">
                Scroll-Linked 3D
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
