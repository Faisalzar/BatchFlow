'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, GraduationCap, Lock, Mail, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { ClickSpark, DotGrid, Magnet } from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';

export default function LoginPage() {
  const router = useRouter();
  const { loginAccount, enterDemoMode } = useClassora();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await loginAccount({ email, password });
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'Login failed.');
      return;
    }
    toast.success('Signed in to BatchFlow!');
    if (res.role === 'parent') router.push('/parent');
    else if (res.role === 'super_admin') router.push('/admin');
    else router.push('/tutor');
  };

  return (
    <DotGrid className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto w-full max-w-5xl flex items-center justify-between">
        <Link href="/">
          <ClassoraLogo />
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link
            href="/register"
            className="rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-all shadow-sm"
          >
            Create Free Class
          </Link>
        </div>
      </div>

      <div className="mx-auto w-full max-w-md my-8">
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 sm:p-8 shadow-editorial">
          <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
            Welcome Back to BatchFlow
          </h1>
          <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
            Sign in as a Tutor or Parent to access your isolated class portal.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                Email Address
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5">
                <Mail className="h-4 w-4 text-zinc-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                Password
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5">
                <Lock className="h-4 w-4 text-zinc-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            <Magnet className="w-full">
              <ClickSpark sparkColor={['#1D4ED8', '#1D4ED8']}>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </ClickSpark>
            </Magnet>
          </form>

          <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-white/[0.06] flex flex-col gap-2.5 text-xs">
            <Link
              href="/student-login"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/40 py-2.5 font-semibold text-[#1D4ED8] dark:text-sky-300 hover:bg-sky-100/70 transition-colors"
            >
              <GraduationCap className="h-4 w-4" />
              Are you a Student? Login with Student ID &amp; PIN
            </Link>

            <div className="pt-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2 flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-[#1D4ED8]" /> Quick Demo Sandbox Preview
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    enterDemoMode('tutor_brightspark');
                    router.push('/tutor');
                  }}
                  className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  BrightSpark Tutor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    enterDemoMode('parent_deshmukh');
                    router.push('/parent');
                  }}
                  className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Parent (2 Siblings)
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="text-center text-xs text-[#52525B] dark:text-zinc-400">
        New tutor?{' '}
        <Link href="/register" className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline">
          Create your free BatchFlow workspace →
        </Link>
      </div>
    </DotGrid>
  );
}
