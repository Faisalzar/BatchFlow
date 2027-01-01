'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Lock, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { useClassora } from '@/lib/data-provider';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { STAFF_PERMISSION_LIST } from '@/lib/staff-permissions';
import { StaffPermissions } from '@/types/database';

interface LoadedInvite {
  id: string;
  tuition_id: string;
  email: string;
  full_name: string;
  staff_title: string;
  permissions: Partial<StaffPermissions>;
  is_revoked: boolean;
  accepted_at: string | null;
  tuitionName: string;
  tuitionTagline?: string;
}

export default function JoinStaffInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const router = useRouter();
  const { currentUser, loginAccount, refreshWorkspace, logout } = useClassora();

  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<LoadedInvite | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`/api/tutor/join-staff?token=${encodeURIComponent(token)}`)
      .then(async (r) => ({ ok: r.ok, json: await r.json().catch(() => null) }))
      .then(({ ok, json }) => {
        if (!active) return;
        if (!ok || !json?.invite) {
          setErrorMsg(json?.error || 'Invite link not found or expired.');
          setLoading(false);
          return;
        }
        const inv = json.invite as LoadedInvite;
        setInvite(inv);
        setFullName(inv.full_name || '');
        setEmail(inv.email || '');
        if (inv.is_revoked) setErrorMsg('This Co-Teacher invite was revoked by the Tuition Owner.');
        else if (inv.accepted_at) setErrorMsg('This Co-Teacher invite was already claimed. Please log in with your credentials.');
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setErrorMsg('Unable to verify staff invite right now.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const grantedList = STAFF_PERMISSION_LIST.filter((p) => Boolean(invite?.permissions?.[p.key]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;

    if (mode === 'signin') {
      setSubmitting(true);
      const loginRes = await loginAccount({ email: email.trim(), password, honeypot, botToken });
      if (!loginRes.ok) {
        setSubmitting(false);
        toast.error(loginRes.error || 'Could not sign in.');
        return;
      }
      const linkRes = await fetch('/api/tutor/join-staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          mode: 'link_current',
          fullName: fullName.trim(),
          phone: phone.trim(),
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      });
      const linkJson = (await linkRes.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      setSubmitting(false);
      if (!linkRes.ok || !linkJson?.ok) {
        toast.error(linkJson?.error || 'Could not link invite to your account.');
        return;
      }
      await refreshWorkspace();
      toast.success(`Joined ${invite.tuitionName} as ${invite.staff_title}!`);
      router.replace('/tutor');
      return;
    }

    if (!fullName.trim() || !email.trim()) {
      toast.error('Please enter your full name and email.');
      return;
    }
    const phoneErr = getMobilePhoneError(phone, {
      required: true,
      label: '10-digit mobile number',
    });
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    const pwErr = getFirstPasswordError(password);
    if (pwErr) {
      toast.error(pwErr);
      return;
    }

    setSubmitting(true);
    const res = await fetch('/api/tutor/join-staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        mode: 'signup',
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        ...(honeypot ? { honeypot } : {}),
        ...(botToken ? { botToken } : {}),
      }),
    });
    const json = (await res.json().catch(() => null)) as {
      ok?: boolean;
      alreadyExists?: boolean;
      error?: string;
    } | null;

    if (!res.ok || !json?.ok) {
      setSubmitting(false);
      toast.error(json?.error || 'Could not join team.');
      if (json?.alreadyExists) setMode('signin');
      return;
    }

    const loginRes = await loginAccount({ email: email.trim(), password, honeypot, botToken });
    setSubmitting(false);
    if (loginRes.ok) {
      toast.success(`Welcome to ${invite.tuitionName}!`);
      router.replace('/tutor');
    } else {
      toast.success('Account created! Sign in with your new credentials.');
      router.replace('/login');
    }
  };

  return (
    <div className="min-h-screen bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4] flex flex-col">
      <header className="border-b border-rose-950/12 dark:border-rose-200/15 bg-[#EBE3E2]/90 dark:bg-[#0E0307]/90 backdrop-blur-xl px-4 sm:px-6 py-3 flex items-center justify-between">
        <Link href="/">
          <ClassoraLogo size="sm" />
        </Link>
        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Link
            href="/login"
            className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#19050B] px-3 py-1.5 text-xs font-semibold hover:border-[#BE123C] transition-colors"
          >
            Login
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-6 sm:p-8 shadow-editorial space-y-5">
          {loading ? (
            <p className="text-center text-sm text-[#5E454C] dark:text-rose-200/75 py-10">Verifying Co-Teacher invite...</p>
          ) : errorMsg || !invite ? (
            <div className="text-center space-y-4 py-4">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1F2] dark:bg-rose-950/60 text-[#BE123C] dark:text-[#FDA4AF]">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                Invite Unavailable
              </h1>
              <p className="text-sm text-[#5E454C] dark:text-rose-200/75">{errorMsg}</p>
              <div className="flex justify-center gap-3 pt-2">
                <Link
                  href="/login"
                  className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs font-semibold text-white transition-colors"
                >
                  Go to Login
                </Link>
                <Link
                  href="/"
                  className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912]"
                >
                  Home
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                  <Users className="h-3.5 w-3.5" /> Co-Teacher / Assistant Invite
                </span>
                <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  Join {invite.tuitionName}
                </h1>
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                  Role: <strong>{invite.staff_title}</strong> · Access only the tools granted by the Tuition Owner.
                </p>
              </div>

              <div className="rounded-xl border border-rose-950/12 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" /> Granted Access Modules
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {grantedList.length === 0 ? (
                    <span className="text-xs text-[#5E454C] dark:text-rose-200/75">Basic read access</span>
                  ) : (
                    grantedList.map((perm) => (
                      <span
                        key={perm.key}
                        className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-[#19050B] border border-rose-950/12 dark:border-rose-200/15 px-2.5 py-0.5 text-[11px] font-medium"
                      >
                        <CheckCircle2 className="h-3 w-3 text-[#059669]" />
                        {perm.label}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {currentUser && (
                <div className="rounded-xl bg-[#FFFBEB] dark:bg-amber-950/50 border border-[#FDE68A] dark:border-amber-800 p-3 text-xs text-[#92400E] dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>Currently signed in as <strong>{currentUser.email}</strong>.</span>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="underline font-semibold cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#FAF5F5] dark:bg-[#140409] border border-rose-950/10 dark:border-rose-200/10 p-1">
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                    mode === 'signup'
                      ? 'bg-white dark:bg-[#260912] text-[#BE123C] dark:text-[#FDA4AF] shadow-sm'
                      : 'text-[#5E454C] dark:text-rose-200/70'
                  }`}
                >
                  New Account Setup
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className={`rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                    mode === 'signin'
                      ? 'bg-white dark:bg-[#260912] text-[#BE123C] dark:text-[#FDA4AF] shadow-sm'
                      : 'text-[#5E454C] dark:text-rose-200/70'
                  }`}
                >
                  Existing Account Sign In
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <BotProtectionFields
                  honeypot={honeypot}
                  onHoneypotChange={setHoneypot}
                  onBotTokenReady={setBotToken}
                />
                {mode === 'signup' && (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Your Full Name *</label>
                      <input
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Prof. Meera Joshi"
                        className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Mobile (10-digit) *</label>
                      <input
                        required
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                        placeholder="9876543210"
                        className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Email Address *</label>
                  <input
                    required
                    type="email"
                    disabled={Boolean(invite.email)}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="coteacher@example.com"
                    className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] disabled:opacity-60"
                  />
                </div>

                {mode === 'signup' ? (
                  <StrongPasswordField value={password} onChange={setPassword} />
                ) : (
                  <div>
                    <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Your Account Password *</label>
                    <input
                      required
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your BatchFlow password"
                      className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-50 cursor-pointer transition-colors"
                >
                  <UserCheck className="h-4 w-4" />
                  {submitting
                    ? 'Joining Class Workspace...'
                    : mode === 'signup'
                      ? 'Activate Co-Teacher Account'
                      : 'Sign In & Accept Invite'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
