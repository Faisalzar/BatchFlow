'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Flame, GraduationCap, KeyRound, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { ClickSpark, Magnet, Waves } from '@/components/reactbits';
import { isSupabaseConfigured } from '@/lib/supabase/config';

export default function StudentLoginPage() {
  const router = useRouter();
  const [studentCode, setStudentCode] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);

  const performLogin = async (code: string, pinVal: string) => {
    setLoading(true);
    try {
      let localCandidate = null;
      if (!isSupabaseConfigured() && typeof window !== 'undefined') {
        try {
          const rawLocal = window.localStorage.getItem('classora_local_db_v1');
          if (rawLocal) {
            const parsed = JSON.parse(rawLocal) as {
              students?: Array<{
                id: string;
                tuition_id: string;
                full_name: string;
                level: string;
                stream_or_board: string | null;
                usual_slot: string;
                student_code: string;
                student_pin_hash: string | null;
                student_portal_enabled: boolean;
                streak_days: number;
                stars_count: number;
              }>;
              tuitions?: Array<{ id: string; name: string; slug: string }>;
            };
            const found = parsed.students?.find(
              (s) => s.student_code.toUpperCase() === code.trim().toUpperCase()
            );
            if (found) {
              const t = parsed.tuitions?.find((x) => x.id === found.tuition_id);
              localCandidate = {
                ...found,
                tuition_name: t?.name ?? 'BatchFlow Tuition',
                tuition_slug: t?.slug ?? '',
              };
            }
          }
        } catch {
          // Ignore
        }
      }

      const res = await fetch('/api/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentCode: code.trim().toUpperCase(),
          pin: pinVal.trim(),
          localCandidate,
        }),
      });
      const json = (await res.json()) as { error?: string; student?: { full_name: string } };
      if (!res.ok) {
        toast.error(json.error || 'Invalid Student ID or PIN.');
        setLoading(false);
        return;
      }
      toast.success(`Welcome back, ${json.student?.full_name ?? 'Scholar'}!`);
      router.push('/student');
    } catch {
      toast.error('Unable to log in right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(studentCode, pin);
  };

  return (
    <Waves className="min-h-screen bg-[#F8F9FC] dark:bg-[#09090B] flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto w-full max-w-5xl flex items-center justify-between">
        <Link href="/">
          <ClassoraLogo />
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link
            href="/login"
            className="text-xs sm:text-sm font-semibold text-[#475569] dark:text-slate-300 hover:text-[#4F46E5]"
          >
            Tutor / Parent Login →
          </Link>
        </div>
      </div>

      <div className="mx-auto w-full max-w-md my-8">
        <div className="rounded-2xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/95 dark:bg-[#121216]/95 p-6 sm:p-8 shadow-editorial backdrop-blur-xl">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm shadow-indigo-500/20 mb-4">
            <GraduationCap className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-bold text-[#0F172A] dark:text-white">
            Student Learning Portal
          </h1>
          <p className="text-sm text-[#475569] dark:text-slate-400 mt-1">
            Enter your Student ID and 4-digit PIN from your tutor to view homework, streaks &amp; exit quizzes.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-slate-200 mb-1">
                Student ID
              </label>
              <input
                type="text"
                required
                value={studentCode}
                onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                placeholder="e.g., BST-101 or VTX-201"
                className="w-full rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-slate-900 px-3.5 py-3 text-sm font-mono-num uppercase tracking-wider outline-none focus:border-[#4F46E5]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0F172A] dark:text-slate-200 mb-1">
                4-Digit Secret PIN
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-slate-900 px-3.5 py-3">
                <KeyRound className="h-4 w-4 text-slate-400" />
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
              <ClickSpark sparkColor={['#4F46E5', '#7C3AED']}>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-brand-gradient hover:opacity-95 py-3.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 disabled:opacity-60 cursor-pointer"
                >
                  <Flame className="h-4 w-4" />
                  {loading ? 'Unlocking Portal...' : 'Enter Student Portal'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </ClickSpark>
            </Magnet>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/[0.06]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-[#4F46E5]" />
              Demo Sandbox Student Previews
            </p>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  setStudentCode('BST-101');
                  setPin('1234');
                  performLogin('BST-101', '1234');
                }}
                className="flex items-center justify-between rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-slate-900 px-3.5 py-2.5 text-left text-xs hover:border-[#4F46E5] transition-colors cursor-pointer"
              >
                <div>
                  <span className="font-semibold text-[#0F172A] dark:text-white">Aarav Deshmukh (8th Std)</span>
                  <span className="block text-[11px] text-[#475569] dark:text-slate-400 font-mono-num">
                    BrightSpark Demo · ID: BST-101 · PIN: 1234
                  </span>
                </div>
                <ArrowRight className="h-4 w-4 text-[#4F46E5]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setStudentCode('VTX-201');
                  setPin('4321');
                  performLogin('VTX-201', '4321');
                }}
                className="flex items-center justify-between rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8F9FC] dark:bg-slate-900 px-3.5 py-2.5 text-left text-xs hover:border-[#4F46E5] transition-colors cursor-pointer"
              >
                <div>
                  <span className="font-semibold text-[#0F172A] dark:text-white">Arjun Malhotra (12th Science)</span>
                  <span className="block text-[11px] text-[#475569] dark:text-slate-400 font-mono-num">
                    Vertex Demo · ID: VTX-201 · PIN: 4321
                  </span>
                </div>
                <ArrowRight className="h-4 w-4 text-[#4F46E5]" />
              </button>
            </div>
          </div>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#475569] dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
            Academic View Only — Zero Fee or Invoice Data Accessible
          </p>
        </div>
      </div>

      <div className="text-center text-xs text-[#475569] dark:text-slate-400">
        Powered by <span className="font-semibold text-[#4F46E5] dark:text-[#818CF8]">BatchFlow</span>
      </div>
    </Waves>
  );
}
