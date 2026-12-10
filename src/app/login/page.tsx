'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Lock,
  Mail,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { ClickSpark, DotGrid, Magnet } from '@/components/reactbits';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { submitStudentPortalLogin } from '@/lib/student-auth-client';

type PortalTab = 'tutor' | 'parent' | 'student';

function LoginHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { loginAccount, enterDemoMode } = useClassora();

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

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await loginAccount({ email, password });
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
    const res = await submitStudentPortalLogin(studentCode, pin);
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
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Password
                    </label>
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
                      placeholder="e.g., BST-101 or VTX-201"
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

            <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-white/[0.06]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2 flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-[#1D4ED8]" /> Quick Demo Sandbox Preview
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    enterDemoMode('tutor_brightspark');
                    router.replace('/tutor');
                  }}
                  className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  BrightSpark Tutor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    enterDemoMode('parent_deshmukh');
                    router.replace('/parent');
                  }}
                  className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Parent (2 Siblings)
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="text-center text-xs text-[#52525B] dark:text-zinc-400">
          Need the dedicated student page?{' '}
          <Link href="/student-login" className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline">
            Open Student Login Portal →
          </Link>
        </div>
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
