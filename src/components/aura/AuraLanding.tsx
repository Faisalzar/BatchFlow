'use client';

import { useState, type CSSProperties } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Archive,
  ChevronRight,
  FileText,
  Forward,
  Inbox,
  Menu,
  MoreHorizontal,
  Paperclip,
  Reply,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';

export function AppleLogo({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 384 512" fill="currentColor" className={className} aria-hidden="true">
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  );
}

export function LogoMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" fill="white" className={className} aria-hidden="true">
      <path d="M 0 128 C 70.692 128 128 185.308 128 256 L 64 256 C 64 220.654 35.346 192 0 192 Z M 256 192 C 220.654 192 192 220.654 192 256 L 128 256 C 128 185.308 185.308 128 256 128 Z M 128 0 C 128 70.692 70.692 128 0 128 L 0 64 C 35.346 64 64 35.346 64 0 Z M 192 0 C 192 35.346 220.654 64 256 64 L 256 128 C 185.308 128 128 70.692 128 0 Z" />
    </svg>
  );
}

export function AppleButton({
  label = 'Download Aura',
  full = false,
}: {
  label?: string;
  full?: boolean;
}) {
  return (
    <button
      type="button"
      className={`group inline-flex items-center justify-center gap-2 rounded-full bg-white text-black font-medium text-sm px-5 py-3 transition-all hover:bg-white/90 active:scale-[0.98] ${
        full ? 'w-full' : ''
      }`}
    >
      <AppleLogo className="w-4 h-4" />
      <span>{label}</span>
      <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-[1px]" />
    </button>
  );
}

export function SectionEyebrow({ label, tag }: { label: string; tag?: string }) {
  return (
    <div className="inline-flex items-center gap-2.5 text-xs font-medium text-white/80">
      <span className="w-1.5 h-1.5 rounded-full bg-white" />
      <span>{label}</span>
      {tag ? (
        <span className="px-2 py-0.5 rounded-full border border-white/10 text-white/50">
          {tag}
        </span>
      ) : null}
    </div>
  );
}

const gradientStyle: CSSProperties = {
  backgroundImage:
    'linear-gradient(to right, #091020 0%, #0B2551 12.5%, #A4F4FD 32.5%, #00d2ff 50%, #0B2551 67.5%, #091020 87.5%, #091020 100%)',
  backgroundSize: '200% auto',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
  WebkitTextFillColor: 'transparent',
  filter: 'url(#c3-noise)',
};

const NAV_LINKS = [
  { label: 'Solutions', href: '#triage' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'Blog', href: '#testimonials' },
  { label: 'Documentation', href: '#inbox' },
  { label: 'Careers', href: '#cta' },
];

const MAC_MENU_ITEMS = ['File', 'Edit', 'View', 'Go', 'Window', 'Help'];

interface MailMessage {
  id: string;
  sender: string;
  initial: string;
  subject: string;
  preview: string;
  time: string;
  unread?: boolean;
  label: string;
  summary: string;
  body: string[];
  signature: string;
  attachment?: string;
}

const MESSAGES: MailMessage[] = [
  {
    id: 'linear',
    sender: 'Linear',
    initial: 'L',
    subject: 'Weekly product digest',
    preview: 'Your team shipped 23 issues this week...',
    time: '9:41 AM',
    unread: true,
    label: 'Work',
    summary:
      'Your team closed 23 issues, merged 14 PRs, and shipped 2 features. Top contributor: Marcus. No action needed.',
    body: [
      'Hi team,',
      'Here is your weekly digest of everything happening across your projects. This was a strong week with significant progress on the Q3 roadmap.',
      'Twenty-three issues were closed, fourteen pull requests were merged, and two customer-facing features went out. The velocity trend continues to climb.',
      'Let me know if you would like a deeper breakdown by project or contributor.',
    ],
    signature: '— The Linear team',
    attachment: 'digest-may-6.pdf',
  },
  {
    id: 'sophia',
    sender: 'Sophia Chen',
    initial: 'S',
    subject: 'Re: Q3 roadmap review',
    preview: 'Thanks for sending the deck over. I had a few thoughts...',
    time: '8:12 AM',
    unread: true,
    label: 'Work',
    summary:
      'Sophia approved milestones 1–2 and suggested moving the mobile sync beta up by one sprint.',
    body: [
      'Hi,',
      'Thanks for sending the deck over. I had a few thoughts on the timeline for Q3 milestones and shared notes directly on slide 7.',
      'Overall the pacing feels solid — happy to sign off before Friday standup.',
    ],
    signature: '— Sophia',
  },
  {
    id: 'figma',
    sender: 'Figma',
    initial: 'F',
    subject: 'Marcus commented on your file',
    preview: 'Love the new direction on the landing hero.',
    time: 'Yesterday',
    label: 'Work',
    summary: 'Marcus left 2 comments in Aura Launch Kit v4 regarding typography contrast.',
    body: [
      'Marcus tagged you in Aura Launch Kit v4:',
      'Love the new direction on the landing hero. The glass specular border reads cleanly against the video backdrop.',
    ],
    signature: '— Figma Notifications',
  },
  {
    id: 'stripe',
    sender: 'Stripe',
    initial: 'S',
    subject: 'Payout of $12,480.00 sent',
    preview: 'Your payout is on its way to your bank...',
    time: 'Yesterday',
    label: 'Finance',
    summary: 'Automated payout of $12,480.00 initiated to Mercury Checking ending in 4012.',
    body: [
      'Your payout of $12,480.00 is on its way to your bank account and should arrive within 1–2 business days.',
    ],
    signature: '— Stripe',
  },
  {
    id: 'vercel',
    sender: 'Vercel',
    initial: 'V',
    subject: 'Deployment ready for aura-web',
    preview: 'Preview is live at aura-web-g3f.vercel.app',
    time: 'Mon',
    label: 'Work',
    summary: 'Production build passed in 42s with zero warnings.',
    body: ['Preview is live at aura-web-g3f.vercel.app with edge middleware active.'],
    signature: '— Vercel',
  },
  {
    id: 'github',
    sender: 'GitHub',
    initial: 'G',
    subject: '[aura/core] PR #482 approved',
    preview: 'david-lim approved your pull request.',
    time: 'Mon',
    label: 'Work',
    summary: 'david-lim approved PR #482 ("Speed up IMAP incremental sync"). Ready to merge.',
    body: ['david-lim approved your pull request with no requested changes. All CI checks green.'],
    signature: '— GitHub',
  },
];

const SIDEBAR_ITEMS = [
  { label: 'Inbox', count: 12, icon: Inbox, active: true },
  { label: 'Starred', count: 3, icon: Star },
  { label: 'Sent', icon: Send },
  { label: 'Drafts', count: 2, icon: FileText },
  { label: 'Archive', icon: Archive },
  { label: 'Trash', icon: Trash2 },
];

const LABEL_DOTS = [
  { name: 'Work', color: '#00d2ff' },
  { name: 'Personal', color: '#A4F4FD' },
  { name: 'Travel', color: '#f59e0b' },
  { name: 'Finance', color: '#10b981' },
];

const TRIAGE_CHIPS = [
  'Auto-categorize',
  'Snooze for later',
  'Silent newsletters',
  'One-tap unsubscribe',
];

const TRIAGE_GROUPS = [
  {
    title: 'Priority',
    count: 4,
    accent: '#ffffff',
    items: ['Sophia Chen — Q3 review', 'David Lim — contract signoff'],
  },
  {
    title: 'Follow-up',
    count: 7,
    accent: '#e5e5e5',
    items: ['Marcus — design review', 'Figma — comment thread'],
  },
  {
    title: 'Updates',
    count: 18,
    accent: '#a3a3a3',
    items: ['Vercel — deploy ready', 'GitHub — PR #482 merged'],
  },
  {
    title: 'Archived',
    count: 13,
    accent: '#525252',
    items: ['Stripe payout · Newsletter · Receipts'],
  },
];

const LOGO_CLOUD = ['Linear', 'Vercel', 'Figma', 'Stripe', 'Ramp', 'Notion', 'Loom', 'Arc'];

const TESTIMONIALS = [
  {
    quote:
      'Aura gave our leadership team four hours of their week back. It reads like email from the future.',
    name: 'Parker Wilf',
    role: 'Group Product Manager',
    company: 'MERCURY',
  },
  {
    quote:
      "The command palette alone has changed how I process messages. I can't imagine going back to a traditional client.",
    name: 'Andrew von Rosenbach',
    role: 'Senior Engineering Program Manager',
    company: 'COHERE',
  },
  {
    quote:
      'Triage that actually understands context. Our team stopped dreading Monday morning inboxes.',
    name: 'Mathies Christensen',
    role: 'Engineering Manager',
    company: 'LUNAR',
  },
];

const PRICING_PLANS = [
  {
    tier: 'Free',
    monthly: 'Free',
    yearly: 'Free',
    desc: 'For creators taking their first steps with Forma.',
    features: [
      'Up to 3 projects in the cloud',
      'Image export up to 1080p',
      'Basic editing tools',
      'Free templates and icons',
      'Access via web and mobile app',
    ],
    pro: false,
  },
  {
    tier: 'Standard',
    monthly: '$9,99/m',
    yearly: '$99,99/y',
    desc: 'For freelancers and small teams who need more freedom and flexibility.',
    features: [
      'Up to 50 projects in the cloud',
      'Export up to 4K',
      'Advanced editing toolkit',
      'Team collaboration (up to 5 members)',
      'Access to premium template library',
    ],
    pro: false,
  },
  {
    tier: 'Pro',
    monthly: '$19,99/m',
    yearly: '$199,99/y',
    desc: 'For studios, agencies, and professional creators working with brands.',
    features: [
      'Unlimited projects',
      'Export up to 8K + animations',
      'AI-powered content generation tools',
      'Unlimited team members',
      'Brand customization',
    ],
    pro: true,
  },
];

export default function AuraLanding({ fontClassName }: { fontClassName: string }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selectedMsgId, setSelectedMsgId] = useState<string>('linear');
  const [yearly, setYearly] = useState(false);

  const selectedMessage = MESSAGES.find((m) => m.id === selectedMsgId) || MESSAGES[0];

  return (
    <div
      className={`${fontClassName} aura-root relative min-h-screen overflow-x-hidden bg-[#0c0c0c] text-white selection:bg-[#3D81E3]/30`}
    >
      {/* Root SVG Noise Filter (multiply grain for shiny headline) */}
      <svg className="fixed w-0 h-0 pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="c3-noise">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.35 0"
            />
            <feComposite in2="SourceGraphic" operator="in" result="noise" />
            <feBlend in="SourceGraphic" in2="noise" mode="multiply" />
          </filter>
        </defs>
      </svg>

      {/* Global Background Video (fixed, behind everything) */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <video
          autoPlay
          loop
          muted
          playsInline
          className="w-full h-full object-cover pointer-events-none"
          src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260508_064122_c4750c0e-7476-4b44-94a2-a85a65c63bf2.mp4"
        />
      </div>

      {/* Fixed vertical guide lines at 36rem container edges */}
      <div className="hidden md:block pointer-events-none fixed inset-y-0 left-1/2 -translate-x-[calc(50%+36rem)] w-px bg-white/10 z-[5]" />
      <div className="hidden md:block pointer-events-none fixed inset-y-0 left-1/2 translate-x-[calc(-50%+36rem)] w-px bg-white/10 z-[5]" />

      {/* Main Content Layer */}
      <div className="relative z-10">
        {/* Section 1 — Navbar */}
        <motion.header
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="max-w-6xl mx-auto px-6 pt-6"
        >
          <div className="flex items-center justify-between">
            <a href="#top" aria-label="Aura Home" className="inline-flex items-center">
              <LogoMark className="w-8 h-8" />
            </a>

            <nav className="hidden md:flex items-center gap-8" aria-label="Primary">
              {NAV_LINKS.map((link, i) => (
                <motion.a
                  key={link.label}
                  href={link.href}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.1 + i * 0.05, ease: 'easeOut' }}
                  className="text-white/70 text-sm font-medium hover:text-white transition-colors"
                >
                  {link.label}
                </motion.a>
              ))}
            </nav>

            <div className="hidden md:block">
              <AppleButton label="Download Aura" />
            </div>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              className="md:hidden w-10 h-10 rounded-full border border-white/10 bg-white/5 inline-flex items-center justify-center text-white"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>

          <AnimatePresence>
            {mobileOpen ? (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="md:hidden mt-4 rounded-2xl liquid-glass p-4 flex flex-col gap-3"
              >
                {NAV_LINKS.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className="text-white/80 hover:text-white text-sm font-medium py-1.5"
                  >
                    {link.label}
                  </a>
                ))}
                <div className="pt-2">
                  <AppleButton label="Download Aura" full />
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </motion.header>

        {/* Section 2 — Hero */}
        <section
          id="top"
          className="max-w-6xl mx-auto px-6 pt-16 md:pt-28 pb-20 text-center flex flex-col items-center"
        >
          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="text-4xl md:text-7xl font-semibold tracking-tight leading-[0.9]"
          >
            <span className="block text-white">Your email.</span>
            <span className="block animate-shiny pb-2" style={gradientStyle}>
              Revitalized
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="mt-8 text-white/60 max-w-md text-base leading-[1.5]"
          >
            Aura is the premier inbox platform for the current era. It leverages powerful AI to
            organize, prioritize, and refine your messages into total clarity.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="mt-8 flex flex-col items-center gap-3"
          >
            <AppleButton label="Download Aura" />
            <span className="text-xs text-white/40">Download for Intel / Apple Silicon</span>
          </motion.div>
        </section>

        {/* Section 3 — macOS Menu Bar Strip */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.9, ease: 'easeOut' }}
          className="w-full h-10 bg-black/40 backdrop-blur-md border-t border-b border-white/10"
        >
          <div className="max-w-6xl mx-auto px-6 h-full flex items-center justify-between text-xs">
            <div className="flex items-center gap-5">
              <div className="flex items-center gap-2">
                <AppleLogo className="w-3.5 h-3.5 text-white" />
                <span className="font-bold text-white">Aura</span>
              </div>
              {MAC_MENU_ITEMS.map((item, idx) => (
                <span
                  key={item}
                  className={`text-white/75 ${idx > 2 ? 'hidden sm:inline' : ''} ${
                    idx > 3 ? 'hidden md:inline' : ''
                  }`}
                >
                  {item}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-3 text-white/80">
              <Search className="w-3.5 h-3.5" />
              <span>Wed May 6 1:09 PM</span>
            </div>
          </div>
        </motion.div>

        {/* Section 4 — Inbox Mockup */}
        <section id="inbox" className="max-w-6xl mx-auto px-6 py-16 md:py-24">
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 1.1, ease: [0.22, 1, 0.36, 1] }}
            className="relative rounded-2xl overflow-hidden border border-white/10 bg-[#0e1014]/90 backdrop-blur-2xl"
          >
            {/* Title bar */}
            <div className="h-10 px-4 border-b border-white/10 flex items-center justify-between bg-black/40">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#ff5f57]" />
                <span className="w-3 h-3 rounded-full bg-[#febc2e]" />
                <span className="w-3 h-3 rounded-full bg-[#28c840]" />
              </div>
              <span className="text-xs text-white/50">Aura — Inbox</span>
              <div className="w-12" />
            </div>

            {/* Body */}
            <div className="grid grid-cols-1 md:grid-cols-12 md:h-[520px]">
              {/* Sidebar */}
              <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-white/10 bg-black/30 p-4 flex flex-col justify-between gap-6">
                <div>
                  <button
                    type="button"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-white text-black text-xs font-semibold px-3 py-2 hover:bg-white/90 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Compose with Aura</span>
                  </button>

                  <div className="mt-4 space-y-1">
                    {SIDEBAR_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.label}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                            item.active
                              ? 'bg-white/10 text-white font-medium'
                              : 'text-white/60 hover:bg-white/5'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <Icon className="w-3.5 h-3.5" />
                            <span>{item.label}</span>
                          </span>
                          {item.count !== undefined ? (
                            <span className="text-[11px] text-white/50">{item.count}</span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] uppercase tracking-wider text-white/40 font-semibold px-2.5 mb-2">
                    Labels
                  </div>
                  <div className="space-y-1.5 px-2.5">
                    {LABEL_DOTS.map((label) => (
                      <div key={label.name} className="flex items-center gap-2.5 text-xs text-white/70">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: label.color }}
                        />
                        <span>{label.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Message list */}
              <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-white/10 flex flex-col overflow-hidden">
                <div className="p-3 border-b border-white/10 flex items-center gap-2 text-white/40">
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <input
                    type="text"
                    readOnly
                    value=""
                    placeholder="Search mail"
                    aria-label="Search mail"
                    className="w-full bg-transparent text-xs text-white placeholder:text-white/40 focus:outline-none"
                  />
                </div>

                <div className="divide-y divide-white/5 overflow-y-auto">
                  {MESSAGES.map((msg) => {
                    const isActive = msg.id === selectedMessage.id;
                    return (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => setSelectedMsgId(msg.id)}
                        className={`w-full text-left px-3.5 py-3 transition-colors ${
                          isActive ? 'bg-white/[0.08]' : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {msg.unread ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#00d2ff] shrink-0" />
                            ) : null}
                            <span className="text-xs font-semibold text-white truncate">
                              {msg.sender}
                            </span>
                          </div>
                          <span className="text-[11px] text-white/40 shrink-0">{msg.time}</span>
                        </div>
                        <div className="text-xs text-white/85 font-medium mt-0.5 truncate">
                          {msg.subject}
                        </div>
                        <div className="text-[11px] text-white/45 mt-0.5 truncate">
                          {msg.preview}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reader */}
              <div className="md:col-span-5 flex flex-col overflow-y-auto">
                <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-white/60">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Reply"
                      className="w-7 h-7 rounded-md hover:bg-white/5 inline-flex items-center justify-center"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Forward"
                      className="w-7 h-7 rounded-md hover:bg-white/5 inline-flex items-center justify-center"
                    >
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Archive"
                      className="w-7 h-7 rounded-md hover:bg-white/5 inline-flex items-center justify-center"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Trash"
                      className="w-7 h-7 rounded-md hover:bg-white/5 inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label="More actions"
                    className="w-7 h-7 rounded-md hover:bg-white/5 inline-flex items-center justify-center"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-5 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-white">{selectedMessage.subject}</h2>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#00d2ff] to-[#0B2551] flex items-center justify-center text-xs font-semibold text-white">
                          {selectedMessage.initial}
                        </div>
                        <div>
                          <div className="text-xs font-medium text-white">
                            {selectedMessage.sender}
                          </div>
                          <div className="text-[11px] text-white/45">
                            to me · {selectedMessage.time}
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[11px] border border-white/10 bg-white/5 text-white/70">
                        {selectedMessage.label}
                      </span>
                    </div>
                  </div>

                  {/* Summary by Aura */}
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#A4F4FD]">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Summary by Aura</span>
                    </div>
                    <p className="mt-1.5 text-xs text-white/75 leading-relaxed">
                      {selectedMessage.summary}
                    </p>
                  </div>

                  {/* Body paragraphs */}
                  <div className="space-y-3 text-xs text-white/75 leading-relaxed">
                    {selectedMessage.body.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                    <p className="text-white/50">{selectedMessage.signature}</p>
                  </div>

                  {selectedMessage.attachment ? (
                    <div className="pt-1">
                      <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-white/75">
                        <Paperclip className="w-3.5 h-3.5 text-white/50" />
                        <span>{selectedMessage.attachment}</span>
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Section 5 — FeatureTriage */}
        <section id="triage" className="max-w-6xl mx-auto px-6 py-20 md:py-28">
          <div className="grid md:grid-cols-2 gap-10 md:gap-16 items-start">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            >
              <SectionEyebrow label="Triage" tag="AI-native" />
              <h2 className="mt-5 text-3xl md:text-5xl font-semibold tracking-tight leading-[1.02] text-white">
                Clear your inbox
                <br />
                in a single pass.
              </h2>
              <p className="mt-6 text-white/60 text-base leading-[1.6] max-w-md">
                Aura reads every message, understands intent, and routes the noise away from the
                signal. Focus on what moves your day forward — the rest handles itself.
              </p>
              <div className="mt-7 flex flex-wrap gap-2">
                {TRIAGE_CHIPS.map((chip) => (
                  <span
                    key={chip}
                    className="text-xs text-white/70 px-3 py-1.5 rounded-full border border-white/10 bg-white/[0.03]"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="liquid-glass rounded-2xl p-5"
            >
              <div className="text-xs text-white/50 font-medium mb-4">Today · 42 messages triaged</div>
              <div className="space-y-3">
                {TRIAGE_GROUPS.map((group) => (
                  <div key={group.title} className="liquid-glass rounded-lg p-3">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: group.accent }}
                        />
                        <span style={{ color: group.accent }}>{group.title}</span>
                      </div>
                      <span className="text-white/50">{group.count}</span>
                    </div>
                    <div className="mt-2 space-y-1">
                      {group.items.map((item) => (
                        <div key={item} className="text-xs text-white/65">
                          {item}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* Section 6 — LogoCloud */}
        <section className="max-w-6xl mx-auto px-6 py-16 md:py-20 text-center">
          <div className="text-xs uppercase tracking-widest text-white/40">
            Trusted by the world&apos;s most thoughtful teams
          </div>
          <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-6 items-center">
            {LOGO_CLOUD.map((name, i) => (
              <motion.div
                key={name}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.5, delay: i * 0.05, ease: 'easeOut' }}
                className="text-sm font-semibold tracking-tight text-white/50 hover:text-white transition-colors"
              >
                {name}
              </motion.div>
            ))}
          </div>
        </section>

        {/* Section 7 — Testimonials */}
        <section id="testimonials" className="max-w-6xl mx-auto px-6 py-20 md:py-28 border-t border-white/10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {TESTIMONIALS.map((t, i) => (
              <motion.figure
                key={t.name}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.65, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                className="liquid-glass rounded-2xl p-6 flex flex-col justify-between"
              >
                <blockquote className="text-sm text-white/80 leading-[1.6]">
                  &ldquo;{t.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-6 pt-5 border-t border-white/10">
                  <div className="text-sm font-semibold text-white">{t.name}</div>
                  <div className="text-xs text-white/50 mt-0.5">{t.role}</div>
                  <div className="text-xs text-white font-semibold tracking-wide mt-2">
                    {t.company}
                  </div>
                </figcaption>
              </motion.figure>
            ))}
          </div>
        </section>

        {/* Section 8 — Pricing */}
        <section id="pricing" className="c3-pricing-section">
          <svg className="fixed w-0 h-0 pointer-events-none" aria-hidden="true">
            <defs>
              <filter id="c3-noise">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.5"
                  numOctaves="2"
                  stitchTiles="stitch"
                />
                <feComponentTransfer>
                  <feFuncA type="linear" slope="0.075" />
                </feComponentTransfer>
                <feComposite in2="SourceGraphic" operator="in" result="noise" />
                <feBlend in="SourceGraphic" in2="noise" mode="overlay" />
              </filter>
            </defs>
          </svg>

          <div className="c3-watermark-container">
            <div className="c3-watermark-main">
              <span className="c3-watermark-line-1">Your email.</span>
              <span className="c3-watermark-line-2">Revitalized</span>
            </div>
          </div>

          <div className="c3-grid">
            {PRICING_PLANS.map((plan) => (
              <div key={plan.tier} className={`c3-card ${plan.pro ? 'c3-card-pro' : ''}`}>
                <div className="c3-tier-small">{plan.tier}</div>
                <div className="c3-tier-large">{yearly ? plan.yearly : plan.monthly}</div>
                <p className="c3-desc">{plan.desc}</p>
                <ul className="c3-list">
                  {plan.features.map((feat) => (
                    <li key={feat}>
                      <span className="c3-check" aria-hidden="true">
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                          <path
                            d="M3 7.5L5.7 10.2L11 4.5"
                            stroke="white"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="c3-btn">
                  Choose Plan
                </button>
              </div>
            ))}
          </div>

          <div className="c3-toggle-wrap">
            <span className="text-sm text-white/80 font-medium">Yearly</span>
            <button
              type="button"
              role="switch"
              aria-checked={yearly}
              aria-label="Toggle yearly billing"
              onClick={() => setYearly((prev) => !prev)}
              className={`c3-toggle ${yearly ? 'active' : ''}`}
            >
              <span className="c3-toggle-knob" />
            </button>
          </div>
        </section>

        {/* Section 9 — FinalCTA */}
        <section id="cta" className="max-w-6xl mx-auto px-6 py-20 md:py-32">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="liquid-glass relative overflow-hidden rounded-3xl px-8 py-16 md:py-24 text-center"
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-30"
              style={{
                background:
                  'radial-gradient(600px circle at 50% 0%, rgba(255,255,255,0.15), transparent 70%)',
              }}
            />

            <div className="relative z-10">
              <h2 className="text-4xl md:text-6xl font-semibold tracking-tight leading-[1.02] text-white">
                Close the tabs.
                <br />
                Open your day.
              </h2>
              <p className="mt-6 text-white/60 max-w-md mx-auto text-sm leading-[1.6]">
                Join thousands of builders, founders, and operators who treat email like a tool —
                not an obligation.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <AppleButton label="Download Aura" />
                <button
                  type="button"
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 text-white text-sm font-medium px-5 py-3 hover:bg-white/5 transition-colors"
                >
                  <span>Talk to sales</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        </section>
      </div>
    </div>
  );
}
