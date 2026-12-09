'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  GraduationCap,
  HelpCircle,
  KeyRound,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { ClickSpark, Magnet, Waves } from '@/components/reactbits';
import { submitStudentPortalLogin } from '@/lib/student-auth-client';

function StudentLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get('tab');

  const [tab, setTab] = useState<'login' | 'access'>(
    initialTabParam === 'access' ? 'access' : 'login'
  );
  const [studentCode, setStudentCode] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setTab(initialTabParam === 'access' ? 'access' : 'login');
  }, [initialTabParam]);

  const performLogin = async (code: string, pinVal: string) => {
    setLoading(true);
    const res = await submitStudentPortalLogin(code, pinVal);
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'Invalid Student ID or PIN.');
      return;
    }
    toast.success(`Welcome back, ${res.fullName ?? 'Scholar'}!`);
    router.replace('/student');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(studentCode, pin);
  };

  return (
    <AuthRedirectGuard studentOnly checkStudent>
      <Waves className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] flex flex-col justify-between p-4 sm:p-6">
        <div className="mx-auto w-full max-w-5xl flex items-center justify-between">
          <Link href="/">
            <ClassoraLogo />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="text-xs sm:text-sm font-semibold text-[#52525B] dark:text-zinc-300 hover:text-[#1D4ED8]"
            >
              Tutor / Parent Login →
            </Link>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md my-8">
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white/95 dark:bg-[#121215]/95 p-6 sm:p-8 shadow-editorial backdrop-blur-xl">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-1 mb-5">
              <button
                type="button"
                onClick={() => setTab('login')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'login'
                    ? 'bg-[#0369A1] text-white shadow-xs'
                    : 'text-[#52525B] dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Sign In (ID &amp; PIN)
              </button>
              <button
                type="button"
                onClick={() => setTab('access')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                  tab === 'access'
                    ? 'bg-[#0369A1] text-white shadow-xs'
                    : 'text-[#52525B] dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
                How to Get Access
              </button>
            </div>

            {tab === 'login' ? (
              <>
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] text-white shadow-sm mb-4">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
                  Student Learning Portal
                </h1>
                <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
                  Enter your Student ID and 4-digit PIN from your tutor to view homework, streaks &amp; exit quizzes.
                </p>

                <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-3 text-sm font-mono-num uppercase tracking-wider outline-none focus:border-[#1D4ED8]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      4-Digit Secret PIN
                    </label>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-3">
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
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] py-3.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                      >
                        <Flame className="h-4 w-4" />
                        {loading ? 'Unlocking Portal...' : 'Enter Student Portal'}
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </ClickSpark>
                  </Magnet>
                </form>
              </>
            ) : (
              <div className="space-y-4">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 text-[#0369A1] dark:text-sky-300">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <h1 className="text-xl font-bold text-[#09090B] dark:text-white">
                  How Students Get BatchFlow Access
                </h1>
                <p className="text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                  To protect student privacy across coaching classes, students don&apos;t self-register with public emails. Instead:
                </p>
                <div className="space-y-2.5 text-xs">
                  <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/70 p-3 flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#09090B] dark:text-white">
                        1. Ask your Tutor for your Student ID &amp; 4-digit PIN
                      </p>
                      <p className="text-[#52525B] dark:text-zinc-400 mt-0.5">
                        Your tutor enables &ldquo;Student Portal Login&rdquo; inside their Students tab and shares your ID (like <span className="font-mono-num font-semibold">BST-101</span>) &amp; PIN.
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/70 p-3 flex items-start gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#09090B] dark:text-white">
                        2. Parents can join with a Class Invite Code
                      </p>
                      <p className="text-[#52525B] dark:text-zinc-400 mt-0.5">
                        If your family wants parent alerts &amp; fee receipts too, sign up at{' '}
                        <Link href="/join" className="font-semibold text-[#1D4ED8] underline">
                          Parent Sign Up →
                        </Link>
                      </p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('login')}
                  className="w-full rounded-xl bg-[#0369A1] hover:bg-[#075985] py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  I have my ID &amp; PIN — Go to Sign In
                </button>
              </div>
            )}

            <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-white/[0.06]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2.5 flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-[#1D4ED8]" />
                Demo Sandbox Student Previews
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setStudentCode('BST-101');
                    setPin('1234');
                    performLogin('BST-101', '1234');
                  }}
                  className="flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-left text-xs hover:border-[#1D4ED8] transition-colors cursor-pointer"
                >
                  <div>
                    <span className="font-semibold text-[#09090B] dark:text-white">Aarav Deshmukh (8th Std)</span>
                    <span className="block text-[11px] text-[#52525B] dark:text-zinc-400 font-mono-num">
                      BrightSpark Demo · ID: BST-101 · PIN: 1234
                    </span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#1D4ED8]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setStudentCode('VTX-201');
                    setPin('4321');
                    performLogin('VTX-201', '4321');
                  }}
                  className="flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-left text-xs hover:border-[#1D4ED8] transition-colors cursor-pointer"
                >
                  <div>
                    <span className="font-semibold text-[#09090B] dark:text-white">Arjun Malhotra (12th Science)</span>
                    <span className="block text-[11px] text-[#52525B] dark:text-zinc-400 font-mono-num">
                      Vertex Demo · ID: VTX-201 · PIN: 4321
                    </span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#1D4ED8]" />
                </button>
              </div>
            </div>

            <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#52525B] dark:text-zinc-400">
              <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
              Academic View Only — Zero Fee or Invoice Data Accessible
            </p>
          </div>
        </div>

        <div className="text-center text-xs text-[#52525B] dark:text-zinc-400">
          Powered by <span className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">BatchFlow</span>
        </div>
      </Waves>
    </AuthRedirectGuard>
  );
}

export default function StudentLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] text-sm text-[#52525B]">
          Loading student portal...
        </div>
      }
    >
      <StudentLoginContent />
    </Suspense>
  );
}
