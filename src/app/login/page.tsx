'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Lock,
  Mail,
  Phone,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { ClickSpark, DotGrid, Magnet } from '@/components/reactbits';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { Modal } from '@/components/ui/Modal';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getFirstPasswordError } from '@/lib/password';
import { sanitizePhoneInput } from '@/lib/phone';
import { submitStudentPortalLogin } from '@/lib/student-auth-client';

type PortalTab = 'tutor' | 'parent' | 'student';

function LoginHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { loginAccount } = useClassora();

  const initialPortalParam = searchParams.get('portal');
  const initialEmailParam = searchParams.get('email') ?? '';
  const [portal, setPortal] = useState<PortalTab>(
    initialPortalParam === 'parent'
      ? 'parent'
      : initialPortalParam === 'student'
        ? 'student'
        : 'tutor'
  );
  const [email, setEmail] = useState(initialEmailParam);

  useEffect(() => {
    if (
      initialPortalParam === 'tutor' ||
      initialPortalParam === 'parent' ||
      initialPortalParam === 'student'
    ) {
      setPortal(initialPortalParam);
    }
    if (initialEmailParam) {
      setEmail(initialEmailParam);
    }
  }, [initialPortalParam, initialEmailParam]);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [studentCode, setStudentCode] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

  // Forgot Password OTP Modal State
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotChannel, setForgotChannel] = useState<'email' | 'phone'>('email');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [forgotResetToken, setForgotResetToken] = useState('');
  const [forgotMaskedEmail, setForgotMaskedEmail] = useState('');
  const [forgotModeInfo, setForgotModeInfo] = useState<'custom_otp' | 'supabase_recovery' | 'local' | null>(null);
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  const openForgotModal = () => {
    setForgotChannel('email');
    setForgotIdentifier(email.trim());
    setForgotStep('request');
    setForgotResetToken('');
    setForgotMaskedEmail('');
    setForgotModeInfo(null);
    setForgotOtp('');
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setForgotOpen(true);
  };

  const handleRequestResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request',
          channel: forgotChannel,
          identifier: forgotIdentifier,
          portal: portal === 'parent' ? 'parent' : 'tutor',
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        mode?: 'custom_otp' | 'supabase_recovery' | 'local';
        maskedEmail?: string;
        resetToken?: string;
        deliveryChannel?: string;
        localHintOtp?: string;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Could not initiate password reset.');
        setForgotBusy(false);
        return;
      }

      setForgotModeInfo(data.mode ?? 'supabase_recovery');
      setForgotMaskedEmail(data.maskedEmail ?? '');
      setForgotResetToken(data.resetToken ?? '');
      setForgotStep('verify');

      if (data.mode === 'local') {
        toast.info(`Local mode test OTP: ${data.localHintOtp ?? '482910'}`);
      } else if (data.deliveryChannel === 'email_via_phone') {
        toast.success(`Found account! Sent OTP / reset email to ${data.maskedEmail}`);
      } else {
        toast.success(`Reset OTP / link sent to ${data.maskedEmail}`);
      }
    } catch {
      toast.error('Network error while requesting password reset.');
    }
    setForgotBusy(false);
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwdErr = getFirstPasswordError(forgotNewPassword);
    if (pwdErr) {
      toast.error(pwdErr);
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      toast.error('Confirm password does not match your new password.');
      return;
    }

    if (forgotModeInfo === 'local') {
      if (forgotOtp.trim() !== '482910') {
        toast.error('Enter local test OTP 482910.');
        return;
      }
      toast.success('Local workspace password reset verified! Sign in now.');
      setForgotOpen(false);
      return;
    }

    setForgotBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          email: forgotChannel === 'email' ? forgotIdentifier.trim() : undefined,
          resetToken: forgotResetToken || undefined,
          otp: forgotOtp.trim(),
          newPassword: forgotNewPassword,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Verification failed.');
        setForgotBusy(false);
        return;
      }
      if (forgotChannel === 'email' && forgotIdentifier.trim()) {
        setEmail(forgotIdentifier.trim());
      }
      toast.success('Password reset complete! Please sign in with your new password.');
      setForgotOpen(false);
    } catch {
      toast.error('Network error verifying OTP.');
    }
    setForgotBusy(false);
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await loginAccount({ email, password, honeypot, botToken });
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'Login failed.');
      return;
    }
    toast.success('Signed in to BatchFlow!');
    router.replace(getDashboardPathForRole(res.role));
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await submitStudentPortalLogin(studentCode, pin, { honeypot, botToken });
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'Invalid Student ID or PIN.');
      return;
    }
    toast.success(`Welcome back, ${res.fullName ?? 'Scholar'}!`);
    router.replace('/student');
  };

  return (
    <AuthRedirectGuard checkStudent={portal === 'student'}>
      <DotGrid className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] flex flex-col justify-between p-4 sm:p-6">
        <div className="mx-auto w-full max-w-5xl flex items-center justify-between">
          <Link href="/">
            <ClassoraLogo />
          </Link>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeToggle />
            <Link
              href="/join"
              className="hidden sm:inline-flex rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-2 text-xs font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#ECFDF5]/70 transition-colors"
            >
              Parent Join
            </Link>
            <Link
              href="/register"
              className="rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-all shadow-sm"
            >
              Tutor Sign Up
            </Link>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md my-8">
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 sm:p-8 shadow-editorial">
            {/* Role Portal Selector */}
            <div
              role="tablist"
              aria-label="Choose portal role"
              className="grid grid-cols-3 gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-1 mb-5"
            >
              {(
                [
                  { id: 'tutor', label: 'Tutor', icon: LayoutDashboard },
                  { id: 'parent', label: 'Parent', icon: Users },
                  { id: 'student', label: 'Student', icon: GraduationCap },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = portal === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPortal(id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white shadow-xs'
                        : 'text-[#52525B] dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>

            {portal !== 'student' ? (
              <>
                <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
                  {portal === 'tutor' ? 'Tutor Workspace Login' : 'Parent Portal Login'}
                </h1>
                <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
                  {portal === 'tutor'
                    ? 'Sign in with your tutor email & password to manage classes, attendance, and fees.'
                    : 'Sign in with your parent email & password to view kids, homework, and fee receipts.'}
                </p>

                <form onSubmit={handleAccountSubmit} className="mt-5 space-y-4">
                  <BotProtectionFields
                    honeypot={honeypot}
                    onHoneypotChange={setHoneypot}
                    onBotTokenReady={setBotToken}
                  />
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Email Address
                    </label>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/15 transition-all">
                      <Mail className="h-4 w-4 text-zinc-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={portal === 'tutor' ? 'tutor@example.com' : 'parent@example.com'}
                        className="w-full bg-transparent text-sm outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-[#09090B] dark:text-zinc-200">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={openForgotModal}
                        className="text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/15 transition-all">
                      <Lock className="h-4 w-4 text-zinc-400 shrink-0" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-transparent text-sm outline-none"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer shrink-0"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <Magnet className="w-full">
                    <ClickSpark sparkColor={['#1D4ED8', '#1D4ED8']}>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                      >
                        {loading
                          ? 'Signing in...'
                          : portal === 'tutor'
                            ? 'Sign In as Tutor'
                            : 'Sign In as Parent'}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </ClickSpark>
                  </Magnet>
                </form>

                {portal === 'tutor' ? (
                  <div className="mt-5 rounded-xl border border-[#BAE6FD] dark:border-sky-800/70 bg-[#F0F9FF] dark:bg-sky-950/30 p-3.5 text-xs flex items-center justify-between gap-2">
                    <span className="text-[#09090B] dark:text-zinc-200">
                      New tutor starting a class?
                    </span>
                    <Link
                      href="/register"
                      className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] dark:text-sky-300 hover:underline shrink-0"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Create Workspace →
                    </Link>
                  </div>
                ) : (
                  <div className="mt-5 rounded-xl border border-[#A7F3D0] dark:border-emerald-800/70 bg-[#ECFDF5] dark:bg-emerald-950/30 p-3.5 space-y-2 text-xs">
                    <p className="font-semibold text-[#065F46] dark:text-emerald-200">
                      First time on BatchFlow as a Parent?
                    </p>
                    <p className="text-[#52525B] dark:text-zinc-300 leading-relaxed">
                      Parents don&apos;t register a separate class — join your child&apos;s tuition class using the Invite Code shared by your tutor.
                    </p>
                    <Link
                      href="/join"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#059669] dark:text-emerald-300 hover:underline"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Parent Sign Up with Invite Code →
                    </Link>
                  </div>
                )}
              </>
            ) : (
              <>
                <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
                  Student Portal Login
                </h1>
                <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
                  Sign in with your tutor-issued Student ID and 4-digit PIN (zero fees shown).
                </p>

                <form onSubmit={handleStudentSubmit} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Student ID
                    </label>
                    <input
                      type="text"
                      required
                      value={studentCode}
                      onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                      placeholder="e.g., CLS-101"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num uppercase tracking-wider outline-none focus:border-[#1D4ED8]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      4-Digit PIN
                    </label>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5">
                      <KeyRound className="h-4 w-4 text-zinc-400" />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        pattern="\d{4}"
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="••••"
                        className="w-full bg-transparent text-base font-mono-num tracking-[0.4em] outline-none"
                      />
                    </div>
                  </div>

                  <Magnet className="w-full">
                    <ClickSpark sparkColor={['#1D4ED8', '#1D4ED8']}>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0369A1] hover:bg-[#075985] py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                      >
                        {loading ? 'Unlocking...' : 'Enter Student Portal'}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </ClickSpark>
                  </Magnet>
                </form>

                <div className="mt-5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/60 p-3.5 space-y-1.5 text-xs">
                  <p className="font-semibold text-[#09090B] dark:text-white">
                    Don&apos;t have a Student ID &amp; PIN yet?
                  </p>
                  <p className="text-[#52525B] dark:text-zinc-400 leading-relaxed">
                    Student login is enabled inside your Tutor&apos;s Students tab for safety.{' '}
                    <Link
                      href="/student-login?tab=access"
                      className="font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline"
                    >
                      Learn how to get access →
                    </Link>
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="text-center text-xs text-[#52525B] dark:text-zinc-400">
          Need the dedicated student page?{' '}
          <Link href="/student-login" className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline">
            Open Student Login Portal →
          </Link>
        </div>

        <Modal
          open={forgotOpen}
          onClose={() => setForgotOpen(false)}
          title={`Reset ${portal === 'parent' ? 'Parent' : 'Tutor'} Password`}
          subtitle="Verify via Email or your registered 10-digit Mobile Number"
          maxWidthClass="max-w-md"
        >
          {forgotStep === 'request' ? (
            <form onSubmit={handleRequestResetOtp} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setForgotChannel('email');
                    setForgotIdentifier(email.trim());
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                    forgotChannel === 'email'
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'text-[#52525B] dark:text-zinc-400'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" /> Email OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForgotChannel('phone');
                    setForgotIdentifier('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                    forgotChannel === 'phone'
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'text-[#52525B] dark:text-zinc-400'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" /> Phone Lookup
                </button>
              </div>

              {forgotChannel === 'email' ? (
                <div>
                  <label className="block text-xs font-semibold mb-1">Registered Email Address *</label>
                  <input
                    type="email"
                    required
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Registered 10-Digit Mobile Number *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(sanitizePhoneInput(e.target.value))}
                    placeholder="10-digit mobile number"
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num outline-none focus:border-[#1D4ED8]"
                  />
                  <p className="text-[11px] text-[#52525B] dark:text-zinc-400 mt-1">
                    Looks up your account by mobile number and sends your verification OTP / reset link directly to the linked email.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={forgotBusy}
                className="w-full rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {forgotBusy ? 'Sending OTP...' : 'Send Verification OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyResetOtp} className="space-y-4">
              <div className="rounded-xl border border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/30 p-3 text-xs text-[#065F46] dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {forgotModeInfo === 'local'
                      ? 'Local Mode OTP Ready (Test OTP: 482910)'
                      : `Reset OTP / link dispatched to ${forgotMaskedEmail}`}
                  </p>
                  <p className="mt-0.5 opacity-90">
                    Enter the OTP code from your email below and choose a strong new password (or click the reset link in your email).
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">OTP / Verification Code *</label>
                <input
                  type="text"
                  required
                  value={forgotOtp}
                  onChange={(e) => setForgotOtp(e.target.value.trim())}
                  placeholder="Enter OTP from email"
                  className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num tracking-widest outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <StrongPasswordField
                label="New Strong Password *"
                value={forgotNewPassword}
                onChange={setForgotNewPassword}
                placeholder="Create a strong new password"
              />

              <div>
                <label className="block text-xs font-semibold mb-1">Confirm New Password *</label>
                <input
                  type="password"
                  required
                  value={forgotConfirmPassword}
                  onChange={(e) => setForgotConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setForgotStep('request')}
                  className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={forgotBusy}
                  className="flex-1 rounded-xl bg-[#059669] hover:bg-emerald-700 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  {forgotBusy ? 'Resetting...' : 'Verify OTP & Update Password'}
                </button>
              </div>
            </form>
          )}
        </Modal>
      </DotGrid>
    </AuthRedirectGuard>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] text-sm text-[#52525B]">
          Loading login portal...
        </div>
      }
    >
      <LoginHubContent />
    </Suspense>
  );
}
