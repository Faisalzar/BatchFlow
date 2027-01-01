'use client';

import React, { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { useClassora } from '@/lib/data-provider';
import { formatAccountIdentifier } from '@/lib/parent-auth';
import {
  evaluatePasswordStrength,
  generateUniqueStrongPassword,
  getFirstPasswordError,
} from '@/lib/password';

export function ChangePasswordCard() {
  const { currentUser, updateAccountPassword } = useClassora();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedNew, setCopiedNew] = useState(false);

  const strength = evaluatePasswordStrength(newPassword);

  const handleGenerateStrong = () => {
    const generated = generateUniqueStrongPassword(14);
    setNewPassword(generated);
    setConfirmPassword(generated);
    setShowNew(true);
    setCopiedNew(false);
    toast.success('Generated a strong 14-character password — copy and save it safely.');
  };

  const handleCopyNew = async () => {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopiedNew(true);
      toast.success('New password copied to clipboard.');
      setTimeout(() => setCopiedNew(false), 2000);
    } catch {
      toast.info('Please copy the password manually.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword.trim()) {
      toast.error('Please enter your current password.');
      return;
    }
    const pwdErr = getFirstPasswordError(newPassword);
    if (pwdErr) {
      toast.error(pwdErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }

    setSaving(true);
    const res = await updateAccountPassword({ currentPassword, newPassword });
    setSaving(false);

    if (!res.ok) {
      toast.error(res.error || 'Could not update password.');
      return;
    }

    toast.success('Password updated! Use your new password next time you sign in.');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
  };

  return (
    <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 sm:p-6 shadow-editorial space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold flex items-center gap-2 text-[#1B0D11] dark:text-white">
            <ShieldCheck className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" /> Account Security &amp; Change Password
          </h2>
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
            Signed in as{' '}
            <strong className="font-mono-num text-[#1B0D11] dark:text-[#FDF2F4]">
              {formatAccountIdentifier(currentUser)}
            </strong>{' '}
            ({currentUser?.role === 'super_admin' ? 'Super Admin' : currentUser?.role || 'Account'})
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateStrong}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#BE123C]/25 dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFE4E6] dark:hover:bg-[#BE123C]/35 cursor-pointer transition-colors"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Generate Strong Password
        </button>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-3 items-start">
        <div>
          <label className="block text-xs font-semibold mb-1">Current Password *</label>
          <div className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2.5 focus-within:border-[#BE123C]">
            <Lock className="h-4 w-4 text-[#8C6D75] shrink-0" />
            <input
              type={showCurrent ? 'text' : 'password'}
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className="w-full bg-transparent text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none"
            />
            <button
              type="button"
              aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
              onClick={() => setShowCurrent((v) => !v)}
              className="text-[#8C6D75] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] cursor-pointer"
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-semibold">New Password *</label>
            {newPassword && (
              <button
                type="button"
                onClick={handleCopyNew}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline cursor-pointer"
              >
                <Copy className="h-3 w-3" /> {copiedNew ? 'Copied!' : 'Copy'}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2.5 focus-within:border-[#BE123C]">
            <KeyRound className="h-4 w-4 text-[#8C6D75] shrink-0" />
            <input
              type={showNew ? 'text' : 'password'}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, A-Z, 0-9, !@#"
              className="w-full bg-transparent text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none"
            />
            <button
              type="button"
              aria-label={showNew ? 'Hide new password' : 'Show new password'}
              onClick={() => setShowNew((v) => !v)}
              className="text-[#8C6D75] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] cursor-pointer"
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Confirm New Password *</label>
          <div className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2.5 focus-within:border-[#BE123C]">
            <KeyRound className="h-4 w-4 text-[#8C6D75] shrink-0" />
            <input
              type={showNew ? 'text' : 'password'}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full bg-transparent text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none"
            />
          </div>
        </div>

        {newPassword.length > 0 && (
          <div className="sm:col-span-3 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-[#5E454C] dark:text-rose-200/75">
                Password Strength:{' '}
                <strong
                  className={
                    strength.isValid
                      ? 'text-[#059669]'
                      : strength.metCount >= 3
                        ? 'text-[#B45309]'
                        : 'text-[#BE123C]'
                  }
                >
                  {strength.label}
                </strong>
              </span>
              <span className="font-mono-num text-[#5E454C] dark:text-rose-200/75">
                {strength.metCount}/{strength.requiredCount} rules
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-rose-950/15 dark:bg-[#260912] overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  strength.isValid
                    ? 'bg-[#059669]'
                    : strength.metCount >= 3
                      ? 'bg-[#D97706]'
                      : 'bg-[#BE123C]'
                }`}
                style={{ width: `${strength.scorePercent}%` }}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-0.5">
              {strength.checks.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center gap-1.5 text-[11px] font-medium ${
                    c.met
                      ? 'text-[#059669] dark:text-emerald-400'
                      : c.id === 'noSpaces'
                        ? 'text-[#BE123C] dark:text-rose-400'
                        : 'text-[#5E454C] dark:text-rose-200/75'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      c.met
                        ? 'border-[#059669] bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669]'
                        : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B]'
                    }`}
                  >
                    {c.met ? (
                      <Check className="h-2.5 w-2.5" />
                    ) : (
                      <span className="h-1 w-1 rounded-full bg-rose-950/35 dark:bg-rose-200/35" />
                    )}
                  </span>
                  <span>{c.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
            Requires 8+ chars with uppercase (A-Z), lowercase (a-z), number (0-9), and symbol (!@#$).
          </p>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs disabled:opacity-50 cursor-pointer transition-colors"
          >
            <KeyRound className="h-4 w-4" />
            {saving ? 'Updating Password...' : 'Update Password'}
          </button>
        </div>
      </form>
    </div>
  );
}
