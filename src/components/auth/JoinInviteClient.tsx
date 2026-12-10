'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { ClickSpark, DotGrid, Magnet } from '@/components/reactbits';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { useClassora } from '@/lib/data-provider';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { Tuition } from '@/types/database';

export function JoinInviteClient({ inviteCode: initialInviteCode = '' }: { inviteCode?: string }) {
  const router = useRouter();
  const { getPublicTuitionByInviteCode, registerParentAccount } = useClassora();

  const [codeInput, setCodeInput] = useState(initialInviteCode.toUpperCase());
  const [activeCode, setActiveCode] = useState(initialInviteCode.trim().toUpperCase());
  const [tuition, setTuition] = useState<Tuition | null>(null);
  const [checking, setChecking] = useState(Boolean(initialInviteCode.trim()));
  const [lookupAttempted, setLookupAttempted] = useState(Boolean(initialInviteCode.trim()));

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [alreadyRegisteredError, setAlreadyRegisteredError] = useState<string | null>(null);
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
  }, [initialInviteCode, getPublicTuitionByInviteCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    setAlreadyRegisteredError(null);
    setSubmitting(true);
    const res = await registerParentAccount({
      fullName,
      phone,
      email,
      password,
      inviteCode: activeCode,
    });
    setSubmitting(false);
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
      toast.success(res.error || 'Parent account created! Check your email to confirm and sign in.');
      router.replace('/login?portal=parent');
      return;
    }
    toast.success('Parent account connected! Any matching student profiles are auto-linked.');
    router.replace('/parent');
  };

  return (
    <AuthRedirectGuard>
      <DotGrid className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] p-4 sm:p-6">
        <div className="mx-auto max-w-5xl flex items-center justify-between mb-8">
          <Link href="/">
            <ClassoraLogo />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login?portal=parent"
              className="text-xs sm:text-sm font-semibold text-[#52525B] dark:text-zinc-300 hover:text-[#1D4ED8]"
            >
              Already joined? Login →
            </Link>
          </div>
        </div>

        <div className="mx-auto max-w-md">
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 sm:p-8 shadow-editorial">
            {checking ? (
              <p className="text-sm text-[#52525B] text-center py-8">Verifying invite code...</p>
            ) : !tuition ? (
              <div className="space-y-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-3 py-1 text-[11px] font-semibold text-[#059669] dark:text-emerald-300">
                    Parent Sign Up
                  </span>
                  <h1 className="text-2xl font-bold text-[#09090B] dark:text-white mt-3">
                    {lookupAttempted ? 'Find Your Child’s Class' : 'Join Your Tutor’s Class'}
                  </h1>
                  <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
                    Enter the Class Invite Code provided by your tutor to link your parent account automatically.
                  </p>
                </div>

                {lookupAttempted && activeCode && (
                  <div className="rounded-xl border border-[#FECDD3] dark:border-rose-800 bg-[#FFF1F2] dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-[#BE123C] dark:text-rose-200">
                    Invite code <span className="font-mono-num font-bold">{activeCode}</span> was not found. Double-check with your tutor or try another code below.
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    lookupCode(codeInput);
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Class Invite Code *
                    </label>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5">
                      <KeyRound className="h-4 w-4 text-zinc-400" />
                      <input
                        type="text"
                        required
                        value={codeInput}
                        onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                        placeholder="e.g., ZARIWA777 or BRIGHT2026"
                        className="w-full bg-transparent text-sm font-mono-num uppercase tracking-wider outline-none"
                      />
                    </div>
                  </div>

                  <Magnet className="w-full">
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#09090B] hover:bg-zinc-800 dark:bg-[#1D4ED8] dark:hover:bg-[#1E40AF] py-3 text-sm font-semibold text-white shadow-sm cursor-pointer"
                    >
                      <Search className="h-4 w-4" />
                      Find Class Workspace
                    </button>
                  </Magnet>
                </form>

                <div className="pt-4 border-t border-zinc-100 dark:border-white/[0.06] space-y-2 text-xs">
                  <p className="font-semibold text-[#52525B] dark:text-zinc-400 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8]" /> Want to test the Demo Parent Sign Up?
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCodeInput('BRIGHT2026');
                      lookupCode('BRIGHT2026');
                    }}
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-left font-medium text-[#09090B] dark:text-zinc-200 hover:border-[#1D4ED8] cursor-pointer flex items-center justify-between"
                  >
                    <span>
                      Try Demo Code <span className="font-mono-num font-bold text-[#1D4ED8]">BRIGHT2026</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#1D4ED8]" />
                  </button>
                </div>
              </div>
            ) : (
              <>
                  <div className="rounded-xl bg-[#F0F9FF] dark:bg-sky-950/40 border border-[#BAE6FD] dark:border-sky-800/70 p-4 mb-5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-300 font-mono-num">
                        Parent Invite · {tuition.invite_code}
                      </p>
                      {!initialInviteCode && (
                        <button
                          type="button"
                          onClick={() => {
                            setTuition(null);
                            setLookupAttempted(false);
                          }}
                          className="text-[11px] font-semibold text-[#52525B] hover:text-[#1D4ED8] underline cursor-pointer"
                        >
                          Change code
                        </button>
                      )}
                    </div>
                    <h1 className="text-xl font-bold text-[#09090B] dark:text-white mt-0.5">
                      Join {tuition.name}
                    </h1>
                    <p className="text-xs text-[#52525B] dark:text-zinc-300 mt-1">
                      Use the same mobile number shared with your tutor to automatically link all your children under one login.
                    </p>
                    {(tuition.invite_code === 'BRIGHT2026' || tuition.invite_code === 'VERTEX2026') && (
                      <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-2.5 py-0.5 text-[10px] font-semibold text-[#059669] dark:text-emerald-300">
                        <Sparkles className="h-3 w-3" /> Demo Sandbox Invite Code
                      </p>
                    )}
                  </div>

                {alreadyRegisteredError && (
                  <div className="mb-4 rounded-xl border border-[#FECDD3] dark:border-rose-800 bg-[#FFF1F2] dark:bg-rose-950/40 p-3.5 text-xs text-[#BE123C] dark:text-rose-200 space-y-2">
                    <div className="flex items-start gap-2 font-medium">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{alreadyRegisteredError}</span>
                    </div>
                    <Link
                      href={`/login?portal=parent&email=${encodeURIComponent(email.trim().toLowerCase())}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#BE123C] px-3 py-1.5 font-semibold text-white hover:bg-rose-800 transition-colors"
                    >
                      Go to Parent Login Now →
                    </Link>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Parent / Guardian Name *</label>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/15 transition-all">
                      <User className="h-4 w-4 text-zinc-400" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Priya Deshmukh"
                        className="w-full bg-transparent text-sm outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold">
                        Registered Phone Number * (Auto-links kids)
                      </label>
                      <span
                        className={`text-[10px] font-mono-num font-semibold ${
                          phone.length === 10
                            ? 'text-[#059669]'
                            : phone.length > 0
                              ? 'text-[#B45309]'
                              : 'text-[#52525B]'
                        }`}
                      >
                        {phone.length}/10
                      </span>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/15 transition-all">
                      <Phone className="h-4 w-4 text-zinc-400" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={phone}
                        onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                        placeholder="10-digit mobile e.g. 9876543210"
                        className="w-full bg-transparent text-sm font-mono-num outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="parent@example.com"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 transition-all"
                    />
                  </div>

                  <StrongPasswordField
                    value={password}
                    onChange={setPassword}
                    label="Create Strong Password *"
                  />

                  <Magnet className="w-full">
                    <ClickSpark sparkColor={['#1D4ED8', '#1D4ED8']}>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] py-3 text-sm font-semibold text-white shadow-sm cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {submitting ? 'Connecting...' : 'Join Parent Portal'}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </ClickSpark>
                  </Magnet>
                </form>

                <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#52525B] dark:text-zinc-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                  Zero visibility into other students&apos; data
                </p>
              </>
            )}
          </div>
        </div>
      </DotGrid>
    </AuthRedirectGuard>
  );
}
