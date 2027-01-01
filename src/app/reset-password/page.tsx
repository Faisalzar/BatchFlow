'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { DotGrid } from '@/components/reactbits';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { getFirstPasswordError } from '@/lib/password';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setChecking(false);
      return;
    }

    const checkSession = async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) setSessionReady(true);
      setChecking(false);
    };
    checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, sess) => {
      if (event === 'PASSWORD_RECOVERY' || Boolean(sess)) {
        setSessionReady(true);
        setChecking(false);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwdErr = getFirstPasswordError(password);
    if (pwdErr) {
      toast.error(pwdErr);
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Confirm Password does not match your new password.');
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      toast.error('Authentication unavailable.');
      return;
    }

    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);

    if (error) {
      toast.error(error.message || 'Could not update password.');
      return;
    }

    await supabase.auth.signOut();
    setDone(true);
    toast.success('Password updated cleanly! Please sign in with your new password.');
  };

  return (
    <DotGrid className="min-h-screen flex flex-col justify-between p-4 sm:p-8 bg-[#EBE3E2] dark:bg-[#0E0307]">
      <div className="mx-auto w-full max-w-6xl flex items-center justify-between">
        <Link href="/">
          <ClassoraLogo />
        </Link>
        <ThemeToggle />
      </div>

      <div className="mx-auto w-full max-w-md my-8">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-6 sm:p-8 shadow-editorial space-y-5">
          {done ? (
            <div className="text-center space-y-4 py-4">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#ECFDF5] dark:bg-emerald-950/50 text-[#059669]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                Password Updated!
              </h1>
              <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
                Your new strong password is active. Sign in to continue to your BatchFlow portal.
              </p>
              <button
                type="button"
                onClick={() => router.replace('/login')}
                className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-3 text-sm font-semibold text-white cursor-pointer transition-colors"
              >
                Go to Login
              </button>
            </div>
          ) : checking ? (
            <div className="py-10 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
              Verifying secure recovery link...
            </div>
          ) : !sessionReady ? (
            <div className="text-center space-y-4 py-4">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFFBEB] dark:bg-amber-950/50 text-[#B45309]">
                <KeyRound className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                Recovery Link Expired or Invalid
              </h1>
              <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
                Please request a fresh password reset OTP / link from the Login page.
              </p>
              <Link
                href="/login"
                className="block w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-3 text-sm font-semibold text-white text-center transition-colors"
              >
                Back to Login
              </Link>
            </div>
          ) : (
            <>
              <div>
                <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                  Set New Password
                </h1>
                <p className="text-sm text-[#5E454C] dark:text-rose-200/75 mt-1">
                  Create a strong new password for your BatchFlow account.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <StrongPasswordField
                  label="New Strong Password *"
                  value={password}
                  onChange={setPassword}
                  placeholder="Create a strong password"
                />

                <div>
                  <label className="block text-xs font-semibold text-[#1B0D11] dark:text-rose-100 mb-1">
                    Confirm New Password *
                  </label>
                  <div className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2.5 focus-within:border-[#BE123C]">
                    <Lock className="h-4 w-4 text-[#8C6D75] shrink-0" />
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full bg-transparent text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      className="text-[#8C6D75] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] cursor-pointer"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {saving ? 'Updating Password...' : 'Save New Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <div />
    </DotGrid>
  );
}
