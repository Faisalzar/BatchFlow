'use client';

import React, { useState } from 'react';
import {
  KeyRound,
  Link2,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { sanitizePhoneInput } from '@/lib/phone';
import { normalizeIndianPhone } from '@/lib/whatsapp';

export function UnlinkedParentConnectCard() {
  const {
    currentUser,
    activeTuition,
    refreshWorkspace,
    linkChildWithStudentCode,
  } = useClassora();

  const [refreshing, setRefreshing] = useState(false);

  const [studentCode, setStudentCode] = useState('');
  const [studentPin, setStudentPin] = useState('');
  const [codeLinking, setCodeLinking] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshWorkspace();
    setRefreshing(false);
    toast.info('Checked your workspace for linked children.');
  };

  const handleLinkByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentCode.trim() || !/^\d{4}$/.test(studentPin.trim())) {
      toast.error('Enter both Student ID and 4-digit Student PIN.');
      return;
    }
    setCodeLinking(true);
    const res = await linkChildWithStudentCode({
      studentCode,
      pin: studentPin,
    });
    setCodeLinking(false);

    if (!res.ok) {
      toast.error(res.error || 'Could not match Student ID and PIN.');
      return;
    }
    toast.success(`Linked ${res.studentName ?? 'your child'} to your Parent Portal!`);
  };

  const tutorWaPhone = normalizeIndianPhone(activeTuition?.phone);
  const tutorWaUrl = tutorWaPhone
    ? `https://wa.me/${tutorWaPhone}?text=${encodeURIComponent(
        `Namaste! I signed in to BatchFlow Parent Portal for *${
          activeTuition?.name ?? 'your class'
        }* (${currentUser?.full_name ?? 'Parent'}, Mobile: ${
          currentUser?.phone || 'Not provided'
        }). Please link my child's student profile.`
      )}`
    : null;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/20 bg-white dark:bg-[#19050B] p-5 sm:p-6 shadow-editorial">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300">
              <UserCheck className="h-3.5 w-3.5" /> Waiting for Child Profile Link
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-[#1B0D11] dark:text-white pt-1">
              Connect Your Child&apos;s Profile
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              You are signed into <strong>{activeTuition?.name ?? 'your class'}</strong>{' '}
              {activeTuition?.invite_code ? (
                <>
                  (Invite Code: <span className="font-mono-num font-semibold">{activeTuition.invite_code}</span>)
                </>
              ) : null}
              . For child privacy, parent mobile linking is verified by your tutor or via your child&apos;s Student ID &amp; 4-digit PIN.
            </p>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:border-[#BE123C] shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <RefreshCw className={`h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF] ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Checking...' : 'Re-Check Now'}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-rose-950/12 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2.5 text-xs text-[#5E454C] dark:text-rose-200/80">
          <span>
            Parent Account: <strong className="text-[#1B0D11] dark:text-white">{currentUser?.full_name}</strong>
          </span>
          <span>·</span>
          <span>
            Registered Phone:{' '}
            <strong className="font-mono-num text-[#1B0D11] dark:text-white">
              {currentUser?.phone || 'Not set'}
            </strong>
          </span>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {/* Option 1: Tutor-Verified Mobile Linking */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF1F2] dark:bg-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]">
              <Phone className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#1B0D11] dark:text-white">
                1. Tutor-Verified Phone Link
              </h2>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                Ask your Coaching Tutor to verify and attach your mobile number.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-rose-950/12 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-3 text-xs text-[#5E454C] dark:text-rose-200/80 space-y-2">
            <p>
              Registered Mobile:{' '}
              <strong className="font-mono-num text-[#1B0D11] dark:text-white">
                {currentUser?.phone || sanitizePhoneInput(currentUser?.phone ?? '') || 'Not provided'}
              </strong>
            </p>
            <p>
              For safety, self-service phone edits cannot attach student profiles automatically. Ask your tutor to link your account in <strong>Students / Parents</strong>, then tap <strong>Re-Check Now</strong>.
            </p>
          </div>
        </div>

        {/* Option 2: Instant Link with Student ID & 4-Digit PIN */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950 text-[#059669]">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#1B0D11] dark:text-white">
                2. Link with Student ID &amp; PIN
              </h2>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                Have your child&apos;s Student ID &amp; 4-digit PIN from your tutor? Connect instantly.
              </p>
            </div>
          </div>

          <form onSubmit={handleLinkByCode} className="space-y-3 pt-1">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold mb-1">Student ID</label>
                <input
                  type="text"
                  required
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                  placeholder="e.g., ZAR-101"
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2.5 text-sm font-mono-num uppercase outline-none focus:border-[#BE123C]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">4-Digit PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  value={studentPin}
                  onChange={(e) => setStudentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2.5 text-sm font-mono-num tracking-widest outline-none focus:border-[#BE123C]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={codeLinking}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#059669] hover:bg-emerald-700 py-2.5 text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              <Link2 className="h-4 w-4" />
              {codeLinking ? 'Verifying...' : 'Verify & Link Child'}
            </button>
          </form>
        </div>
      </div>

      {/* Tutor Direct Contact Card */}
      <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-[#5E454C] dark:text-rose-200/75">
          <ShieldCheck className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF] shrink-0 mt-0.5" />
          <p>
            If your tutor hasn&apos;t enrolled your child yet, message them with your registered mobile number (
            <span className="font-mono-num font-semibold text-[#1B0D11] dark:text-white">
              {currentUser?.phone || sanitizePhoneInput(currentUser?.phone ?? '') || 'set above'}
            </span>
            ) — once they click <strong>+ Enroll Child</strong> or <strong>Link</strong> in their Students tab, refresh this page.
          </p>
        </div>

        {tutorWaUrl && (
          <a
            href={tutorWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shrink-0"
          >
            <WhatsAppIcon className="h-4 w-4" /> Message Tutor on WhatsApp
          </a>
        )}
      </div>
    </div>
  );
}
