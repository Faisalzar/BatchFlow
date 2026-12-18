'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, Lock, LogOut, Mail, Shield, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { Profile } from '@/types/database';

interface AdminLoginGateProps {
  currentUser: Profile | null;
  onLogout: () => Promise<void>;
  onLoginAdmin: (input: {
    email: string;
    password: string;
    portal: 'admin';
    honeypot?: string;
    botToken?: string;
  }) => Promise<{ ok: boolean; role?: string; error?: string }>;
}

export function AdminLoginGate({ currentUser, onLogout, onLoginAdmin }: AdminLoginGateProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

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
    toast.success('Platform Admin session unlocked.');
  };

  const handleSwitchSession = async () => {
    await onLogout();
    setErrorMsg(null);
    toast.info('Signed out of active portal. Enter administrator credentials below.');
  };

  const wrongPortalRole = currentUser && currentUser.role !== 'super_admin';

  return (
    <div
      style={{
        fontFamily: 'var(--font-body), ui-sans-serif, system-ui, sans-serif',
      }}
      className="min-h-screen relative overflow-x-hidden bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1D0B12] dark:text-[#FAF2F3] flex flex-col justify-between p-4 sm:p-8 transition-colors duration-300"
    >
      {/* Ambient Ruby Stage Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-0"
      >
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
            className="rounded-full border border-rose-950/15 dark:border-rose-200/20 bg-white/80 dark:bg-[#19070D]/80 backdrop-blur-md px-4 py-2 text-xs font-semibold text-[#1D0B12] dark:text-rose-100 hover:border-[#BE123C]/50 transition-colors"
          >
            Tutor / Parent Login
          </Link>
        </div>
      </header>

      {/* Center Vault Card */}
      <main className="relative z-10 mx-auto w-full max-w-md my-10">
        <div className="rounded-[24px] border border-rose-950/12 dark:border-rose-200/18 bg-white/92 dark:bg-[#17060C]/90 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_28px_70px_-24px_rgba(38,8,19,0.28)] dark:shadow-[0_32px_80px_-20px_rgba(0,0,0,0.85)] space-y-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BE123C]/25 dark:border-[#FDA4AF]/25 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-1 text-[11px] font-semibold tracking-wider uppercase text-[#BE123C] dark:text-[#FDA4AF]">
              <Shield className="h-3.5 w-3.5" /> Restricted Endpoint · /admin
            </span>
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
              Founder and multi-tenant operations sign in strictly at <code className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-rose-950/10 dark:bg-rose-200/10">/admin</code>. Tutor &amp; parent login routes do not accept administrator credentials.
            </p>
          </div>

          {wrongPortalRole ? (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">
                    Currently signed in as {currentUser.role === 'parent' ? 'Parent' : 'Tutor'} ({currentUser.email})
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
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#BE123C] hover:bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white cursor-pointer transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign Out &amp; Unlock Admin
                </button>
                <Link
                  href={getDashboardPathForRole(currentUser.role)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-950/15 dark:border-rose-200/20 px-4 py-2 text-xs font-semibold hover:bg-rose-950/5 dark:hover:bg-white/5 transition-colors"
                >
                  Return to My Portal
                </Link>
              </div>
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
                    placeholder="founder@batchflow.in"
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
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-110 py-3 text-sm font-semibold text-white shadow-[0_14px_34px_rgba(190,18,60,0.34)] transition-all disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'Verifying Admin Session...' : 'Unlock Platform Console'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="relative z-10 text-center text-xs text-[#6B4753] dark:text-rose-200/50">
        BatchFlow Operations · Strict route-locked administrative authentication
      </footer>
    </div>
  );
}
