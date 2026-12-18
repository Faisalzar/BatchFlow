'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { useClassora } from '@/lib/data-provider';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { Tuition } from '@/types/database';
import '@/components/auth/portal-cinema.css';

export function JoinInviteClient({
  inviteCode: initialInviteCode = '',
  initialTuition = null,
}: {
  inviteCode?: string;
  initialTuition?: Tuition | null;
}) {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { getPublicTuitionByInviteCode, registerParentAccount } = useClassora();

  const [codeInput, setCodeInput] = useState(initialInviteCode.toUpperCase());
  const [activeCode, setActiveCode] = useState(initialInviteCode.trim().toUpperCase());
  const [tuition, setTuition] = useState<Tuition | null>(initialTuition);
  const [checking, setChecking] = useState(Boolean(initialInviteCode.trim()) && !initialTuition);
  const [lookupAttempted, setLookupAttempted] = useState(Boolean(initialInviteCode.trim()));

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');
  const [alreadyRegisteredError, setAlreadyRegisteredError] = useState<string | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const lookupCode = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) {
      toast.error('Please enter the Class Invite Code shared by your tutor.');
      return;
    }
    setChecking(true);
    setLookupAttempted(true);
    setActiveCode(clean);
    const found = await getPublicTuitionByInviteCode(clean);
    setTuition(found);
    setChecking(false);
    if (!found) {
      toast.error(`No active tuition class found for code "${clean}".`);
    }
  };

  useEffect(() => {
    const cleanInitial = initialInviteCode.trim().toUpperCase();
    if (!cleanInitial) {
      setChecking(false);
      return;
    }
    if (
      initialTuition &&
      initialTuition.invite_code.trim().toUpperCase() === cleanInitial
    ) {
      setTuition(initialTuition);
      setChecking(false);
      return;
    }
    let mounted = true;
    getPublicTuitionByInviteCode(cleanInitial).then((found) => {
      if (mounted) {
        setTuition(found);
        setChecking(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, [initialInviteCode, initialTuition, getPublicTuitionByInviteCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    const phoneErr = getMobilePhoneError(phone, {
      required: true,
      label: 'Registered parent mobile number',
    });
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    const pwdErr = getFirstPasswordError(password);
    if (pwdErr) {
      toast.error(pwdErr);
      return;
    }
    submitLockRef.current = true;
    setAlreadyRegisteredError(null);
    setSubmitting(true);
    try {
      const res = await registerParentAccount({
        fullName,
        phone,
        email,
        password,
        inviteCode: activeCode,
        honeypot,
        botToken,
      });
      if (!res.ok) {
        const msg = res.error || 'Could not join class.';
        toast.error(msg);
        if (res.alreadyRegistered) {
          setAlreadyRegisteredError(msg);
          const loginUrl = `/login?portal=parent&email=${encodeURIComponent(email.trim().toLowerCase())}`;
          if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
          redirectTimerRef.current = setTimeout(() => {
            router.replace(loginUrl);
          }, 1600);
        }
        return;
      }
      if (res.needsEmailConfirm) {
        toast.success(
          res.error || 'Parent account created! Check your email to confirm and sign in.'
        );
        router.replace('/login?portal=parent');
        return;
      }
      toast.success('Parent account connected! Any matching student profiles are auto-linked.');
      router.replace('/parent');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthRedirectGuard>
      <StudioCursor isDark={isDark} accent="ruby" />
      <div className="cinema-ruby-root flex flex-col justify-between p-4 sm:p-6">
        {/* Fixed Fullscreen Studying Desk Video Backdrop */}
        <div className="cinema-video-stage" aria-hidden="true">
          <video
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            onCanPlay={() => setVideoReady(true)}
            className={`cinema-video-media ${videoReady ? 'opacity-100' : 'opacity-85'} transition-opacity duration-700`}
            src="/videos/parent-study.mp4"
          />
          <div className="cinema-scrim" />
          <div className="cinema-halo" />
        </div>

        {/* Top Navigation Bar */}
        <header className="relative z-10 mx-auto w-full max-w-6xl flex items-center justify-between gap-3">
          <Link href="/" data-cursor="cta" className="inline-flex items-center">
            <ClassoraLogo
              variant="ruby"
              onDark
              showWordmark
              subtitle="Parent Connect"
              hideSubtitleOnMobile
            />
          </Link>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeToggle variant="ruby" />
            <Link
              href="/login?portal=parent"
              data-cursor="cta"
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/25 bg-black/45 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-white hover:border-rose-300/60 hover:bg-black/65 transition-all"
            >
              <ArrowLeft className="h-3.5 w-3.5 hidden sm:inline" />
              <span>Already joined? Login</span>
            </Link>
          </div>
        </header>

        {/* Centered Frosted Ruby Glass Parent Join Card */}
        <main className="relative z-10 mx-auto w-full max-w-[460px] my-8">
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.45, ease: [0.22, 0.7, 0.2, 1] }}
            className="cinema-glass-card p-6 sm:p-8"
          >
            {checking ? (
              <p className="text-sm text-[#5C3A45] dark:text-rose-200/75 text-center py-8">
                Verifying invite code...
              </p>
            ) : !tuition ? (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BE123C]/25 dark:border-rose-300/25 bg-[#FFF1F2] dark:bg-[#BE123C]/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#BE123C] dark:text-[#FDA4AF]">
                    <Sparkles className="h-3.5 w-3.5" /> Parent Sign Up
                  </span>
                  <h1 className="cin-display text-2xl sm:text-[30px] font-bold tracking-tight leading-[1.08] pt-1">
                    {lookupAttempted ? (
                      <>
                        Find your child&apos;s{' '}
                        <span className="cin-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                          class
                        </span>
                      </>
                    ) : (
                      <>
                        Join your tutor&apos;s{' '}
                        <span className="cin-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                          class
                        </span>
                      </>
                    )}
                  </h1>
                  <p className="text-xs sm:text-sm text-[#5C3A45] dark:text-rose-200/72 leading-relaxed">
                    Enter the Class Invite Code provided by your tutor to link your parent portal, attendance alerts, and UPI receipts automatically.
                  </p>
                </div>

                {lookupAttempted && activeCode && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#FECDD3] dark:border-rose-800 bg-[#FFF1F2] dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-[#BE123C] dark:text-rose-200"
                  >
                    Invite code <span className="font-mono-num font-bold">{activeCode}</span> was not found. Double-check with your tutor and try again.
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    lookupCode(codeInput);
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label
                      htmlFor="join-invite-code"
                      className="block text-xs font-semibold mb-1.5"
                    >
                      Class Invite Code *
                    </label>
                    <div className="cinema-input-shell">
                      <KeyRound className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/65 shrink-0" />
                      <input
                        id="join-invite-code"
                        type="text"
                        required
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                        placeholder="e.g., APEX2026"
                        className="w-full bg-transparent text-sm font-mono-num uppercase tracking-wider outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    data-cursor="cta"
                    className="cinema-pill-cta cursor-pointer"
                  >
                    <Search className="h-4 w-4" />
                    <span>Find Class Workspace</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-[#BE123C]/22 dark:border-rose-300/20 bg-[#FFF1F2]/85 dark:bg-[#BE123C]/18 p-4 mb-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#BE123C] dark:text-[#FDA4AF] font-mono-num">
                      Parent Invite &middot; {tuition.invite_code}
                    </p>
                    {!initialInviteCode && (
                      <button
                        type="button"
                        onClick={() => {
                          setTuition(null);
                          setLookupAttempted(false);
                        }}
                        className="text-[11px] font-semibold text-[#5C3A45] dark:text-rose-200/75 hover:text-[#BE123C] dark:hover:text-white underline cursor-pointer"
                      >
                        Change code
                      </button>
                    )}
                  </div>
                  <h1 className="cin-display text-xl sm:text-2xl font-bold mt-1">
                    Join {tuition.name}
                  </h1>
                  <p className="text-xs text-[#5C3A45] dark:text-rose-200/75 mt-1 leading-relaxed">
                    Use the same mobile number shared with your tutor to automatically link all siblings under one login.
                  </p>
                </div>

                {alreadyRegisteredError && (
                  <div className="mb-4 rounded-xl border border-[#FECDD3] dark:border-rose-800 bg-[#FFF1F2] dark:bg-rose-950/50 p-3.5 text-xs text-[#BE123C] dark:text-rose-200 space-y-2">
                    <div className="flex items-start gap-2 font-medium">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{alreadyRegisteredError}</span>
                    </div>
                    <Link
                      href={`/login?portal=parent&email=${encodeURIComponent(email.trim().toLowerCase())}`}
                      className="inline-flex items-center gap-1 rounded-full bg-[#BE123C] px-3.5 py-1.5 font-semibold text-white hover:bg-rose-800 transition-colors"
                    >
                      Go to Parent Login Now →
                    </Link>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <BotProtectionFields
                    honeypot={honeypot}
                    onHoneypotChange={setHoneypot}
                    onBotTokenReady={setBotToken}
                  />

                  <div>
                    <label
                      htmlFor="join-full-name"
                      className="block text-xs font-semibold mb-1.5"
                    >
                      Parent / Guardian Name *
                    </label>
                    <div className="cinema-input-shell">
                      <User className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/65 shrink-0" />
                      <input
                        id="join-full-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Priya Deshmukh"
                        className="w-full bg-transparent text-sm outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="join-phone"
                        className="block text-xs font-semibold"
                      >
                        Registered Phone Number * (Auto-links kids &amp; recovery)
                      </label>
                      <span
                        className={`text-[10px] font-mono-num font-semibold ${
                          phone.length === 10
                            ? 'text-[#059669]'
                            : phone.length > 0
                              ? 'text-[#B45309]'
                              : 'text-[#8C5B68] dark:text-rose-200/60'
                        }`}
                      >
                        {phone.length}/10
                      </span>
                    </div>
                    <div className="cinema-input-shell">
                      <Phone className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/65 shrink-0" />
                      <input
                        id="join-phone"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={phone}
                        onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                        placeholder="10-digit mobile e.g. 9876543210"
                        className="w-full bg-transparent text-sm font-mono-num outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="join-email"
                      className="block text-xs font-semibold mb-1.5"
                    >
                      Email Address *
                    </label>
                    <div className="cinema-input-shell">
                      <Mail className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/65 shrink-0" />
                      <input
                        id="join-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="parent@example.com"
                        className="w-full bg-transparent text-sm outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                      />
                    </div>
                  </div>

                  <StrongPasswordField
                    value={password}
                    onChange={setPassword}
                    label="Create Strong Password *"
                    variant="ruby"
                  />

                  <button
                    type="submit"
                    disabled={submitting}
                    data-cursor="cta"
                    className="cinema-pill-cta disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{submitting ? 'Connecting...' : 'Join Parent Portal'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#5C3A45] dark:text-rose-200/70">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                  Zero visibility into other students&apos; data
                </p>
              </>
            )}

            <div className="mt-5 pt-4 border-t border-rose-950/10 dark:border-rose-200/12 flex items-center justify-between text-[11px] text-[#5C3A45] dark:text-rose-200/65">
              <Link href="/student-login" className="hover:text-[#BE123C] dark:hover:text-[#FDA4AF] font-semibold">
                Student PIN Portal →
              </Link>
              <Link href="/register" className="hover:text-[#BE123C] dark:hover:text-[#FDA4AF] font-semibold">
                Tutor? Open Class
              </Link>
            </div>
          </motion.div>
        </main>

        {/* Grounded Minimal Cinema Footer */}
        <footer className="relative z-10 text-center text-xs text-rose-100/70 flex flex-wrap items-center justify-center gap-3 pb-1">
          <span>&copy; 2026 BatchFlow &middot; Zariwala Coaching OS</span>
          <span>&middot;</span>
          <Link href="/login?portal=parent" className="hover:text-white underline underline-offset-2">
            Parent Sign In
          </Link>
          <span>&middot;</span>
          <Link href="/contact" className="hover:text-white underline underline-offset-2">
            Support
          </Link>
        </footer>
      </div>
    </AuthRedirectGuard>
  );
}
