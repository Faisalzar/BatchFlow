'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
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
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { normalizeIndianPhone } from '@/lib/whatsapp';

export function UnlinkedParentConnectCard() {
  const {
    currentUser,
    activeTuition,
    refreshWorkspace,
    updateParentPhoneAndRelink,
    linkChildWithStudentCode,
  } = useClassora();

  const [phone, setPhone] = useState(currentUser?.phone ?? '');
  const [phoneSaving, setPhoneSaving] = useState(false);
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

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = getMobilePhoneError(phone, {
      required: true,
      label: 'Parent mobile number',
    });
    if (err) {
      toast.error(err);
      return;
    }
    setPhoneSaving(true);
    const res = await updateParentPhoneAndRelink(phone);
    setPhoneSaving(false);

    if (!res.ok) {
      toast.error(res.error || 'Could not update your phone number.');
      return;
    }
    if (res.linkedCount > 0) {
      toast.success(`Found and linked ${res.linkedCount} child profile(s)!`);
    } else {
      toast.warning(
        `Saved mobile ${sanitizePhoneInput(phone)}. No enrolled child matched yet — ask your tutor to check the parent phone saved on your child's profile.`
      );
    }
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
          currentUser?.phone || sanitizePhoneInput(phone) || 'Not provided'
        }). Please link my child's student profile.`
      )}`
    : null;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800/70 bg-white dark:bg-[#121215] p-5 sm:p-6 shadow-editorial">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-800 px-3 py-1 text-xs font-semibold text-[#B45309] dark:text-amber-300">
              <UserCheck className="h-3.5 w-3.5" /> Waiting for Child Profile Link
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-[#09090B] dark:text-white pt-1">
              Connect Your Child&apos;s Profile
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
              You are signed into <strong>{activeTuition?.name ?? 'your class'}</strong>{' '}
              {activeTuition?.invite_code ? (
                <>
                  (Invite Code: <span className="font-mono-num font-semibold">{activeTuition.invite_code}</span>)
                </>
              ) : null}
              . To view attendance, homework, fees, and Student Portal login details, your parent account needs to match your child&apos;s record.
            </p>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-4 py-2.5 text-xs sm:text-sm font-semibold hover:border-[#1D4ED8] shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 text-[#1D4ED8] ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Checking...' : 'Re-Check Now'}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/70 px-3.5 py-2.5 text-xs text-[#52525B] dark:text-zinc-300">
          <span>
            Parent Account: <strong className="text-[#09090B] dark:text-white">{currentUser?.full_name}</strong>
          </span>
          <span>·</span>
          <span>
            Registered Phone:{' '}
            <strong className="font-mono-num text-[#09090B] dark:text-white">
              {currentUser?.phone || 'Not set'}
            </strong>
          </span>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {/* Option 1: Update Phone & Auto-Match */}
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950 text-[#1D4ED8]">
              <Phone className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#09090B] dark:text-white">
                1. Match by Registered Mobile
              </h2>
              <p className="text-xs text-[#52525B] dark:text-zinc-400">
                Enter the exact 10-digit parent number saved by your tutor.
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePhone} className="space-y-3 pt-1">
            <div>
              <label className="block text-xs font-semibold mb-1">
                Parent Mobile Number (10 digits)
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                placeholder="10-digit mobile number"
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <button
              type="submit"
              disabled={phoneSaving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] py-2.5 text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {phoneSaving ? 'Checking & Saving...' : 'Save Phone & Auto-Link'}
            </button>
          </form>
        </div>

        {/* Option 2: Instant Link with Student ID & 4-Digit PIN */}
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950 text-[#059669]">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#09090B] dark:text-white">
                2. Link with Student ID &amp; PIN
              </h2>
              <p className="text-xs text-[#52525B] dark:text-zinc-400">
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
                  className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-sm font-mono-num uppercase outline-none focus:border-[#1D4ED8]"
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
                  className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-sm font-mono-num tracking-widest outline-none focus:border-[#1D4ED8]"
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
      <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-[#52525B] dark:text-zinc-400">
          <ShieldCheck className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5" />
          <p>
            If your tutor hasn&apos;t enrolled your child yet, message them with your registered mobile number (
            <span className="font-mono-num font-semibold text-[#09090B] dark:text-white">
              {currentUser?.phone || sanitizePhoneInput(phone) || 'set above'}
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
