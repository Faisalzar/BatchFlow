'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Phone, ShieldCheck, User } from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { ClickSpark, DotGrid, Magnet } from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';
import { Tuition } from '@/types/database';

export function JoinInviteClient({ inviteCode }: { inviteCode: string }) {
  const router = useRouter();
  const { getPublicTuitionByInviteCode, registerParentAccount } = useClassora();

  const [tuition, setTuition] = useState<Tuition | null>(null);
  const [checking, setChecking] = useState(true);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let mounted = true;
    getPublicTuitionByInviteCode(inviteCode).then((found) => {
      if (mounted) {
        setTuition(found);
        setChecking(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, [inviteCode, getPublicTuitionByInviteCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await registerParentAccount({
      fullName,
      phone,
      email,
      password,
      inviteCode,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not join class.');
      return;
    }
    toast.success('Parent account connected! Any matching student profiles are auto-linked.');
    router.push('/parent');
  };

  return (
    <DotGrid className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] p-4 sm:p-6">
      <div className="mx-auto max-w-5xl flex items-center justify-between mb-8">
        <Link href="/">
          <ClassoraLogo />
        </Link>
        <ThemeToggle />
      </div>

      <div className="mx-auto max-w-md">
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 sm:p-8 shadow-editorial">
          {checking ? (
            <p className="text-sm text-[#52525B] text-center py-8">Verifying invite code...</p>
          ) : !tuition ? (
            <div className="text-center space-y-3 py-6">
              <h1 className="text-xl font-bold text-[#09090B] dark:text-white">
                Invite Code Not Found
              </h1>
              <p className="text-sm text-[#52525B] dark:text-zinc-400">
                Code <span className="font-mono-num font-bold">{inviteCode}</span> did not match any active tuition class.
              </p>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white"
              >
                Go to Login
              </Link>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-[#F0F9FF] dark:bg-sky-950/40 border border-[#BAE6FD] dark:border-sky-800/70 p-4 mb-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-300 font-mono-num">
                  Parent Invite Link · {tuition.invite_code}
                </p>
                <h1 className="text-xl font-bold text-[#09090B] dark:text-white mt-0.5">
                  Join {tuition.name}
                </h1>
                <p className="text-xs text-[#52525B] dark:text-zinc-300 mt-1">
                  Use the same mobile number shared with your tutor to automatically link all your children under one login.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">Parent / Guardian Name *</label>
                  <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5">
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
                  <label className="block text-xs font-semibold mb-1">
                    Registered Phone Number * (Auto-links your kids)
                  </label>
                  <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5">
                    <Phone className="h-4 w-4 text-zinc-400" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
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
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Create Password *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                  />
                </div>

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
  );
}
