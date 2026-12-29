'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Banknote,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  MapPin,
  Phone,
  Send,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { ClickSpark, DotGrid, Magnet, SpotlightCard } from '@/components/reactbits';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { BatchFlowLoader } from '@/components/ui/BatchFlowLoader';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { sanitizeSafeUrl } from '@/lib/sanitize';
import { Tuition } from '@/types/database';

export function MiniSiteClient({
  slug,
  initialTuition = null,
}: {
  slug: string;
  initialTuition?: Tuition | null;
}) {
  const { theme } = useTheme();
  const { getPublicTuitionBySlug, submitPublicInquiry, ready } = useClassora();

  const [tuition, setTuition] = useState<Tuition | null>(initialTuition);
  const [loading, setLoading] = useState(!initialTuition);

  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [studentName, setStudentName] = useState('');
  const [level, setLevel] = useState(initialTuition?.levels_offered?.[0] ?? '');
  const [preferredSlot, setPreferredSlot] = useState(
    initialTuition?.sessions_offered?.[0] ?? 'Morning'
  );
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

  useEffect(() => {
    if (initialTuition) {
      setTuition(initialTuition);
      setLevel((prev) => prev || initialTuition.levels_offered?.[0] || '');
      setPreferredSlot((prev) => prev || initialTuition.sessions_offered?.[0] || 'Morning');
      setLoading(false);
      return;
    }
    if (!ready) return;
    let active = true;
    getPublicTuitionBySlug(slug).then((found) => {
      if (!active) return;
      setTuition(found);
      if (found) {
        setLevel(found.levels_offered[0] ?? '');
        setPreferredSlot(found.sessions_offered[0] ?? 'Morning');
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [initialTuition, ready, slug, getPublicTuitionBySlug]);

  const handleInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tuition || submitLockRef.current) return;
    const phoneErr = getMobilePhoneError(phone, {
      required: true,
      label: 'WhatsApp / Phone number',
    });
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitPublicInquiry({
        tuitionId: tuition.id,
        contactName,
        phone,
        studentName,
        level,
        preferredSlot,
        message,
        honeypot,
        botToken,
      });
      if (!res.ok) {
        toast.error(res.error || 'Could not submit inquiry.');
        return;
      }
      setSubmitted(true);
      toast.success(`Inquiry sent to ${tuition.name}!`);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return <BatchFlowLoader label="Opening class page..." />;
  }

  if (!tuition) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] p-6 text-center space-y-4">
        <ClassoraLogo />
        <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
          Class Page Not Found or Temporarily Paused
        </h1>
        <p className="text-sm text-[#52525B] max-w-md">
          No active tuition workspace matched <code className="font-mono-num">/t/{slug}</code> (or admissions are temporarily paused).
        </p>
        <Link href="/" className="rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] px-5 py-2.5 text-sm font-semibold text-white">
          Back to BatchFlow Home
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] text-[#09090B] dark:text-zinc-50">
      <header className="border-b border-[#E4E4E7] dark:border-white/[0.08] bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-xl sticky top-0 z-30">
        <div className="mx-auto max-w-6xl flex items-center justify-between px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            {(() => {
              const safeLogoUrl = sanitizeSafeUrl(tuition.logo_url, { allowDataImage: true, allowRelative: true });
              return safeLogoUrl ? (
              <img
                src={safeLogoUrl}
                alt={tuition.name}
                className="h-10 w-10 rounded-xl object-cover border border-[#E4E4E7]"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] flex items-center justify-center text-white font-bold text-lg shadow-sm">
                {tuition.name.slice(0, 2).toUpperCase()}
              </div>
            );
            })()}
            <div>
              <h1 className="text-base sm:text-lg font-bold text-[#09090B] dark:text-white leading-tight">
                {tuition.name}
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1D4ED8] dark:text-[#3B82F6]">
                <ShieldCheck className="h-3 w-3" /> Verified on BatchFlow
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/login?portal=parent"
              className="hidden sm:inline-flex items-center rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3.5 py-2 text-xs font-semibold hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800"
            >
              Parent Login
            </Link>
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('admission-form')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              Enquire Now
            </button>
          </div>
        </div>
      </header>

      <DotGrid className="px-4 sm:px-6 py-10 sm:py-16">
        <div className="mx-auto max-w-6xl grid gap-8 lg:grid-cols-12 items-start">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300">
              <span className="h-2 w-2 rounded-full bg-[#1D4ED8] dark:bg-sky-400" />
              Admissions Open · {tuition.levels_offered.length} Standards / Batches
            </div>

            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#09090B] dark:text-white">
              {tuition.name}
            </h2>
            <p className="text-base sm:text-lg text-[#52525B] dark:text-zinc-300 leading-relaxed">
              {tuition.tagline || 'Dedicated mentorship, small batch attention, and weekly concept tracking.'}
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              {tuition.address && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 shadow-editorial">
                  <MapPin className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm">
                    <p className="font-semibold text-[#09090B] dark:text-white">Centre Location</p>
                    <p className="text-[#52525B] dark:text-zinc-400 mt-0.5">{tuition.address}</p>
                  </div>
                </div>
              )}
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 shadow-editorial">
                <Clock className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm">
                  <p className="font-semibold text-[#09090B] dark:text-white">Batch Timings</p>
                  <p className="text-[#52525B] dark:text-zinc-400 mt-0.5">
                    {tuition.timings_text || tuition.sessions_offered.join(' · ')}
                  </p>
                </div>
              </div>
            </div>

            <SpotlightCard
              theme={theme === 'dark' ? 'dark' : 'light'}
              proximity={80}
              ambient={true}
              spotlightColor="rgba(29, 78, 216, 0.1)"
              className="!p-6 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08]"
            >
              <div className="flex items-center gap-2 mb-3">
                <GraduationCap className="h-5 w-5 text-[#1D4ED8]" />
                <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                  Standards, Courses &amp; Batches Taught
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {tuition.levels_offered.map((lvl) => (
                  <span
                    key={lvl}
                    className="rounded-xl border border-[#BAE6FD] dark:border-sky-800/70 bg-[#F0F9FF] dark:bg-sky-950/50 px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#1D4ED8] dark:text-sky-200"
                  >
                    {lvl}
                  </span>
                ))}
              </div>

              <div className="mt-5 pt-4 border-t border-zinc-100 dark:border-white/[0.06]">
                <div className="flex items-center gap-2 mb-2.5">
                  <BookOpen className="h-4 w-4 text-[#09090B] dark:text-zinc-300" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
                    Subjects Covered
                  </h4>
                </div>
                <div className="flex flex-wrap gap-2">
                  {tuition.subjects.map((sub) => (
                    <span
                      key={sub}
                      className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 text-xs font-medium text-[#09090B] dark:text-zinc-200"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              </div>
            </SpotlightCard>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {tuition.phone && (
                <a
                  href={`tel:${tuition.phone}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 font-semibold font-mono-num"
                >
                  <Phone className="h-3.5 w-3.5 text-[#059669]" />
                  Call {tuition.phone}
                </a>
              )}
              {tuition.accepts_upi && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/40 px-3.5 py-2 font-semibold text-[#0369A1] dark:text-sky-300">
                  <Smartphone className="h-3.5 w-3.5" /> Direct UPI Accepted
                </span>
              )}
              {tuition.accepts_cash && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/40 px-3.5 py-2 font-semibold text-[#B45309] dark:text-amber-300">
                  <Banknote className="h-3.5 w-3.5" /> Cash Fees Accepted
                </span>
              )}
            </div>
          </div>

          <div id="admission-form" className="lg:col-span-5">
            <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 shadow-editorial">
              {submitted ? (
                <div className="text-center py-8 space-y-3">
                  <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] dark:bg-emerald-950 text-[#059669]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <h3 className="text-xl font-bold text-[#09090B] dark:text-white">
                    Admission Inquiry Received!
                  </h3>
                  <p className="text-sm text-[#52525B] dark:text-zinc-300">
                    Thank you, <strong>{contactName}</strong>. {tuition.name} will contact you shortly regarding{' '}
                    <strong>{studentName}</strong> ({level}).
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setContactName('');
                      setPhone('');
                      setStudentName('');
                      setMessage('');
                    }}
                    className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Submit Another Inquiry
                  </button>
                </div>
              ) : (
                <>
                  <h3 className="text-xl font-bold text-[#09090B] dark:text-white">
                    Admission Inquiry Form
                  </h3>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-1">
                    Book a free demo class or ask about fees &amp; batch timings.
                  </p>

                  <form onSubmit={handleInquiry} className="mt-5 space-y-3.5">
                    <BotProtectionFields
                      honeypot={honeypot}
                      onHoneypotChange={setHoneypot}
                      onBotTokenReady={setBotToken}
                    />
                    <div>
                      <label className="block text-xs font-semibold mb-1">Parent / Contact Name *</label>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">WhatsApp / Phone Number (10 digits) *</label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={phone}
                        onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                        placeholder="10-digit mobile number"
                        className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num outline-none focus:border-[#1D4ED8]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">Student Name *</label>
                      <input
                        type="text"
                        required
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder="Student's full name"
                        className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold mb-1">Standard / Course *</label>
                        <select
                          required
                          value={level}
                          onChange={(e) => setLevel(e.target.value)}
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                        >
                          {tuition.levels_offered.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">Preferred Session</label>
                        <select
                          value={preferredSlot}
                          onChange={(e) => setPreferredSlot(e.target.value)}
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                        >
                          {tuition.sessions_offered.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Message / School or College Name
                      </label>
                      <textarea
                        rows={2}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Board, subjects needed, or preferred callback time..."
                        className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-sm outline-none focus:border-[#1D4ED8]"
                      />
                    </div>

                    <Magnet className="w-full">
                      <ClickSpark sparkColor={['#1D4ED8', '#1D4ED8']}>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                        >
                          <Send className="h-4 w-4" />
                          {submitting ? 'Sending...' : 'Request Admission Callback'}
                        </button>
                      </ClickSpark>
                    </Magnet>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      </DotGrid>

      <footer className="border-t border-[#E4E4E7] dark:border-white/[0.08] py-6 px-4 text-center">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-[#52525B] hover:text-[#1D4ED8]"
        >
          <ClassoraLogo size="sm" showWordmark={false} />
          <span>
            Powered by <strong>BatchFlow</strong> — Build your free class mini-site
          </span>
        </Link>
      </footer>
    </div>
  );
}
