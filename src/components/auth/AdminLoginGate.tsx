'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { OtpVerificationModal } from '@/components/auth/OtpVerificationModal';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { Profile } from '@/types/database';

interface AdminLoginGateProps {
  currentUser: Profile | null;
  supabaseEnabled: boolean;
  onLogout: () => Promise<void>;
  onCompleteAdminMfa: () => Promise<void>;
  onLoginAdmin: (input: {
    email: string;
    password: string;
    portal: 'admin';
    honeypot?: string;
    botToken?: string;
  }) => Promise<{
    ok: boolean;
    role?: string;
    error?: string;
    mfaStatus?: 'none' | 'challenge_required' | 'enroll_required';
    factorId?: string | null;
  }>;
}

export function AdminLoginGate({
  currentUser,
  supabaseEnabled,
  onLogout,
  onCompleteAdminMfa,
  onLoginAdmin,
}: AdminLoginGateProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

  // TOTP Authenticator MFA State
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const mfaFactorIdRef = useRef<string | null>(null);
  const [otpOpen, setOtpOpen] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollUri, setEnrollUri] = useState('');
  const [enrollSecret, setEnrollSecret] = useState('');
  const [secretCopied, setSecretCopied] = useState(false);

  const setActiveFactorId = (id: string | null) => {
    mfaFactorIdRef.current = id;
    setMfaFactorId(id);
  };

  const wrongPortalRole = currentUser && currentUser.role !== 'super_admin';
  const pendingAdminMfa = currentUser?.role === 'super_admin';

  // If the admin refreshed /admin while still at AAL1, detect their factor state automatically
  useEffect(() => {
    if (!pendingAdminMfa || !supabaseEnabled || otpOpen || enrollOpen) return;
    let active = true;
    const checkFactors = async () => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      const { data } = await supabase.auth.mfa.listFactors();
      if (!active) return;
      const verifiedTotp = data?.totp?.find((f) => f.status === 'verified');
      if (verifiedTotp?.id) {
        setActiveFactorId(verifiedTotp.id);
      } else {
        setActiveFactorId(null);
      }
    };
    void checkFactors();
    return () => {
      active = false;
    };
  }, [pendingAdminMfa, supabaseEnabled, otpOpen, enrollOpen]);

  const beginTotpEnrollment = async () => {
    if (!supabaseEnabled) {
      setActiveFactorId('local-totp');
      setEnrollOpen(false);
      setOtpOpen(true);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      toast.error('Supabase client unavailable.');
      return;
    }

    setEnrolling(true);
    setEnrollOpen(true);
    setEnrollUri('');
    setEnrollSecret('');

    try {
      const { data: existing } = await supabase.auth.mfa.listFactors();
      const verifiedExisting = (existing?.totp ?? []).find((f) => f.status === 'verified');
      if (verifiedExisting?.id) {
        setActiveFactorId(verifiedExisting.id);
        setEnrollOpen(false);
        setEnrolling(false);
        setOtpOpen(true);
        return;
      }

      // Remove any leftover unverified TOTP factors so retries never collide on friendlyName
      const staleFactors = (existing?.all ?? []).filter(
        (f) => f.factor_type === 'totp' && f.status === 'unverified'
      );
      for (const stale of staleFactors) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id });
      }

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'BatchFlow Admin Authenticator',
        issuer: 'BatchFlow',
      });

      if (error || !data || data.type !== 'totp') {
        setEnrollOpen(false);
        toast.error(error?.message || 'Could not initialize Google Authenticator setup.');
        setEnrolling(false);
        return;
      }

      setActiveFactorId(data.id);
      setEnrollUri(data.totp.uri);
      setEnrollSecret(data.totp.secret);
    } catch {
      setEnrollOpen(false);
      toast.error('Unable to start authenticator enrollment. Please try again.');
    }
    setEnrolling(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    const res = await onLoginAdmin({
      email: email.trim(),
      password,
      portal: 'admin',
      honeypot,
      botToken,
    });
    setLoading(false);

    if (!res.ok) {
      const msg = res.error || 'Invalid administrator credentials.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (!supabaseEnabled) {
      if (process.env.NODE_ENV === 'production') {
        setErrorMsg('Supabase authentication is required in production deployments.');
        toast.error('Supabase authentication is not configured.');
        return;
      }
      setActiveFactorId('local-totp');
      setOtpOpen(true);
      toast.info('Local mode: Enter test Authenticator code 482910.');
      return;
    }

    if (res.mfaStatus === 'challenge_required' && res.factorId) {
      setActiveFactorId(res.factorId);
      setOtpOpen(true);
      return;
    }

    // First-time Admin Authenticator setup: open QR code enrollment modal directly
    await beginTotpEnrollment();
  };

  const handleVerifyAuthenticatorCode = async (
    code: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!supabaseEnabled) {
      if (process.env.NODE_ENV === 'production') {
        return { ok: false, error: 'Supabase authentication required in production.' };
      }
      if (code !== '482910') {
        return { ok: false, error: 'Incorrect 6-digit code. In local mode, enter 482910.' };
      }
      return { ok: true };
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return { ok: false, error: 'Authenticator session unavailable. Please reload and try again.' };
    }

    let activeFactorId = mfaFactorIdRef.current || mfaFactorId;
    if (!activeFactorId) {
      const { data: factorsData } = await supabase.auth.mfa.listFactors();
      const candidate =
        factorsData?.totp?.find((f) => f.status === 'verified') ||
        factorsData?.totp?.[0];
      if (candidate?.id) {
        activeFactorId = candidate.id;
        setActiveFactorId(candidate.id);
      }
    }

    if (!activeFactorId) {
      return {
        ok: false,
        error: 'Authenticator setup expired. Click "Back to sign in" and scan the QR code again.',
      };
    }

    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: activeFactorId,
      code,
    });

    if (error) {
      const lower = error.message?.toLowerCase() ?? '';
      if (lower.includes('not found') || lower.includes('expired')) {
        return {
          ok: false,
          error: 'Authenticator setup expired. Click "Back to sign in" and scan the fresh QR code.',
        };
      }
      return {
        ok: false,
        error: 'Incorrect authenticator code. Enter the current 6-digit code from Google Authenticator.',
      };
    }

    return { ok: true };
  };

  const handleMfaComplete = async () => {
    setOtpOpen(false);
    setEnrollOpen(false);
    await onCompleteAdminMfa();
    toast.success('Authenticator verified! Platform Admin console unlocked.');
  };

  const handleCopySecret = async () => {
    if (!enrollSecret) return;
    try {
      await navigator.clipboard.writeText(enrollSecret);
      setSecretCopied(true);
      toast.success('Manual setup key copied.');
      setTimeout(() => setSecretCopied(false), 2000);
    } catch {
      toast.info('Please copy the setup key manually.');
    }
  };

  const handleSwitchSession = async () => {
    setOtpOpen(false);
    setEnrollOpen(false);
    setActiveFactorId(null);
    await onLogout();
    setErrorMsg(null);
    toast.info('Signed out of active portal.');
  };

  return (
    <div
      style={{
        fontFamily: 'var(--font-body), ui-sans-serif, system-ui, sans-serif',
      }}
      className="min-h-screen relative overflow-x-hidden bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1D0B12] dark:text-[#FAF2F3] flex flex-col justify-between p-4 sm:p-8 transition-colors duration-300"
    >
      {/* Ambient Ruby Stage Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div
          className="absolute -top-32 left-1/2 -translate-x-1/2 w-[780px] h-[420px] rounded-full blur-[120px] opacity-35 dark:opacity-45"
          style={{
            background: isDark
              ? 'radial-gradient(circle, rgba(225,29,72,0.45) 0%, rgba(190,18,60,0.12) 55%, transparent 75%)'
              : 'radial-gradient(circle, rgba(190,18,60,0.18) 0%, rgba(253,164,175,0.22) 55%, transparent 75%)',
          }}
        />
      </div>

      {/* Top Navigation Row */}
      <header className="relative z-10 mx-auto w-full max-w-5xl flex items-center justify-between gap-4">
        <Link href="/" className="inline-flex items-center">
          <ClassoraLogo variant="ruby" subtitle="Founder Console" />
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle variant="ruby" />
          <Link
            href="/login"
            className="rounded-[10px] border border-rose-950/15 dark:border-rose-200/20 bg-white/80 dark:bg-[#19070D]/80 backdrop-blur-md px-4 py-2 text-xs font-semibold text-[#1D0B12] dark:text-rose-100 hover:border-[#BE123C]/50 transition-colors"
          >
            Tutor / Parent Login
          </Link>
        </div>
      </header>

      {/* Center Vault Card */}
      <main className="relative z-10 mx-auto w-full max-w-md my-10">
        <div className="rounded-[24px] border border-rose-950/12 dark:border-rose-200/18 bg-white/92 dark:bg-[#17060C]/90 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_28px_70px_-24px_rgba(38,8,19,0.28)] dark:shadow-[0_32px_80px_-20px_rgba(0,0,0,0.85)] space-y-6">
          <div className="space-y-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#BE123C] dark:text-[#FDA4AF]">
              <Shield className="h-3.5 w-3.5" /> Restricted endpoint · MFA protected
            </p>
            <h1
              style={{ fontFamily: 'var(--font-display), var(--font-body), sans-serif' }}
              className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#1D0B12] dark:text-white leading-tight"
            >
              Platform Admin{' '}
              <span
                style={{ fontFamily: 'var(--font-instrument-italic), Georgia, serif' }}
                className="italic font-normal text-[#BE123C] dark:text-[#FB7185]"
              >
                Vault
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-[#5C3A45] dark:text-rose-200/70 leading-relaxed">
              Protected by password plus your 6-digit{' '}
              <strong className="font-semibold text-[#1D0B12] dark:text-white">
                Google Authenticator
              </strong>{' '}
              code. No tenant data loads until MFA succeeds.
            </p>
          </div>

          {wrongPortalRole ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">
                    Currently signed in as {currentUser.role === 'parent' ? 'Parent' : 'Tutor'} (
                    {currentUser.email})
                  </p>
                  <p className="mt-1 opacity-85">
                    Sign out of the active workspace before authenticating with your Platform Admin account.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSwitchSession}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white cursor-pointer transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign Out &amp; Unlock Admin
                </button>
                <Link
                  href={getDashboardPathForRole(currentUser.role)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/20 px-4 py-2 text-xs font-semibold hover:bg-rose-950/5 dark:hover:bg-white/5 transition-colors"
                >
                  Return to My Portal
                </Link>
              </div>
            </div>
          ) : pendingAdminMfa ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#BE123C]/22 dark:border-rose-300/20 bg-[#FFF1F2]/80 dark:bg-[#BE123C]/18 p-4 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                  <Smartphone className="h-4 w-4 shrink-0" />
                  <span>Second Factor Required ({currentUser.email})</span>
                </div>
                <p className="text-[#5C3A45] dark:text-rose-200/75 leading-relaxed">
                  {mfaFactorId && supabaseEnabled
                    ? 'Enter the rotating 6-digit code from your Google Authenticator app to unlock the dashboard.'
                    : 'Connect your Google Authenticator app once to lock this founder account with TOTP MFA.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!supabaseEnabled) {
                    setActiveFactorId('local-totp');
                    setOtpOpen(true);
                  } else if (mfaFactorId) {
                    setOtpOpen(true);
                  } else {
                    void beginTotpEnrollment();
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-105 py-3 text-sm font-semibold text-white shadow-[0_14px_34px_rgba(190,18,60,0.34)] transition-all cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {mfaFactorId || !supabaseEnabled
                    ? 'Enter Authenticator Code'
                    : 'Connect Google Authenticator'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleSwitchSession}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/18 py-2.5 text-xs font-semibold text-[#5C3A45] dark:text-rose-200/75 hover:text-[#BE123C] dark:hover:text-white cursor-pointer transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out &amp; Switch Account
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <BotProtectionFields
                honeypot={honeypot}
                onHoneypotChange={setHoneypot}
                onBotTokenReady={setBotToken}
              />

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-[#BE123C] dark:text-rose-200"
                >
                  {errorMsg}
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5"
                >
                  Administrator Email
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF7F6] dark:bg-[#0E0307] px-3.5 py-2.5 focus-within:border-[#BE123C] focus-within:ring-2 focus-within:ring-[#BE123C]/20 transition-all">
                  <Mail className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/60 shrink-0" />
                  <input
                    id="admin-email"
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="batchflowofficial@gmail.com"
                    className="w-full bg-transparent text-sm outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5"
                >
                  Master Password
                </label>
                <div className="flex items-center gap-2.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF7F6] dark:bg-[#0E0307] px-3.5 py-2.5 focus-within:border-[#BE123C] focus-within:ring-2 focus-within:ring-[#BE123C]/20 transition-all">
                  <Lock className="h-4 w-4 text-[#8C5B68] dark:text-rose-300/60 shrink-0" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-transparent text-sm outline-none placeholder:text-[#9A7480] dark:placeholder:text-rose-200/35"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-[#8C5B68] dark:text-rose-300/60 hover:text-[#BE123C] dark:hover:text-rose-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-105 py-3 text-sm font-semibold text-white shadow-[0_14px_34px_rgba(190,18,60,0.34)] transition-all disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Verifying Password...' : 'Unlock Platform Console'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="relative z-10 text-center text-xs text-[#6B4753] dark:text-rose-200/50">
        BatchFlow Operations · Route-locked + Google Authenticator AAL2 MFA
      </footer>

      {/* First-Time Google Authenticator QR Setup Modal */}
      <AnimatePresence>
        {enrollOpen && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!enrolling) setEnrollOpen(false);
              }}
              className="fixed inset-0 bg-[#0E0307]/60 backdrop-blur-md"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Connect Google Authenticator"
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="relative z-10 w-full max-w-[430px] rounded-[26px] border border-rose-950/15 dark:border-rose-200/20 bg-white/95 dark:bg-[#17060C]/95 backdrop-blur-2xl p-6 sm:p-7 shadow-[0_32px_90px_-18px_rgba(14,3,7,0.65)] text-[#1D0B12] dark:text-[#FAF2F3] space-y-5"
            >
              <button
                type="button"
                aria-label="Close setup modal"
                onClick={() => setEnrollOpen(false)}
                className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-950/10 dark:border-rose-200/15 bg-white/80 dark:bg-white/5 text-[#5C3A45] dark:text-rose-200/70 hover:text-[#BE123C] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="text-center space-y-1.5">
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#BE123C] to-[#E11D48] text-white shadow-md">
                  <Smartphone className="h-6 w-6" />
                </div>
                <h2
                  style={{ fontFamily: 'var(--font-display), var(--font-body), sans-serif' }}
                  className="text-2xl font-bold tracking-tight pt-1"
                >
                  Link{' '}
                  <span
                    style={{ fontFamily: 'var(--font-instrument-italic), Georgia, serif' }}
                    className="italic font-normal text-[#BE123C] dark:text-[#FB7185]"
                  >
                    Authenticator
                  </span>
                </h2>
                <p className="text-xs text-[#5C3A45] dark:text-rose-200/72 leading-relaxed">
                  Scan this QR code in Google Authenticator (or Authy / Microsoft Authenticator) to protect your founder console permanently.
                </p>
              </div>

              {enrolling || !enrollUri ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3 text-xs text-[#5C3A45] dark:text-rose-200/70">
                  <Loader2 className="h-7 w-7 animate-spin text-[#BE123C]" />
                  <span>Generating your private authenticator key...</span>
                </div>
              ) : (
                <>
                  <div className="mx-auto w-fit rounded-2xl bg-white p-3.5 border border-rose-950/12 shadow-sm">
                    <QRCodeSVG value={enrollUri} size={172} level="M" />
                  </div>

                  <div className="rounded-xl border border-rose-950/12 dark:border-rose-200/16 bg-[#FAF7F6] dark:bg-[#0E0307] px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-[#8C5B68] dark:text-rose-300/65">
                        Manual Setup Key
                      </p>
                      <p className="font-mono text-xs font-semibold truncate tracking-wider mt-0.5">
                        {enrollSecret}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopySecret()}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-950/12 dark:border-rose-200/16 bg-white dark:bg-[#19070D] hover:text-[#BE123C] cursor-pointer"
                      aria-label="Copy setup key"
                    >
                      {secretCopied ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <p className="text-[11px] text-center text-[#5C3A45] dark:text-rose-200/65 leading-relaxed">
                    If an older BatchFlow entry was saved earlier without completing verification, remove it from Google Authenticator first and scan this QR code.
                  </p>

                  <button
                    type="button"
                    onClick={() => {
                      setEnrollOpen(false);
                      setOtpOpen(true);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-105 py-3 text-sm font-semibold text-white shadow-[0_14px_32px_rgba(190,18,60,0.34)] cursor-pointer"
                  >
                    <span>I Scanned It — Enter 6-Digit Code</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Reusable Ruby 6-Digit OTP Verification Popup (Connected to Google Authenticator TOTP) */}
      <OtpVerificationModal
        open={otpOpen}
        onClose={() => {
          setOtpOpen(false);
          void handleSwitchSession();
        }}
        titlePrefix="Authenticator"
        titleAccent="code"
        subtitle="Open Google Authenticator and enter the 6-digit code for"
        maskedTarget={email.trim() || currentUser?.email || 'BatchFlow Admin'}
        localHintOtp={!supabaseEnabled ? '482910' : null}
        submitLabel="Verify & Unlock Console"
        verifiedLabel="Console Unlocked!"
        cancelLabel="Back to sign in"
        onVerify={handleVerifyAuthenticatorCode}
        onVerifiedComplete={() => void handleMfaComplete()}
      />
    </div>
  );
}
