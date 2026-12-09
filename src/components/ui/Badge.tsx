'use client';

import React from 'react';
import { Banknote, Smartphone } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FeeStatus, PaymentMode, PaymentPref } from '@/types/database';

export function PaymentModeBadge({
  mode,
  utrLast4,
  className,
}: {
  mode: PaymentMode | PaymentPref | null | undefined;
  utrLast4?: string | null;
  className?: string;
}) {
  if (!mode || mode === 'any') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] dark:border-white/10 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-medium text-[#475569] dark:text-slate-300',
          className
        )}
      >
        UPI / Cash
      </span>
    );
  }

  if (mode === 'upi') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full border border-[#BAE6FD] dark:border-sky-800/70 bg-[#F0F9FF] dark:bg-sky-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-[#0369A1] dark:text-sky-300',
          className
        )}
      >
        <Smartphone className="h-3 w-3" />
        UPI{utrLast4 ? ` · ${utrLast4}` : ''}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309] dark:text-amber-300',
        className
      )}
    >
      <Banknote className="h-3 w-3" />
      Cash
    </span>
  );
}

export function FeeStatusBadge({
  status,
  paymentMode,
}: {
  status: FeeStatus;
  paymentMode?: PaymentMode | null;
}) {
  switch (status) {
    case 'paid':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800/70 px-2.5 py-0.5 text-xs font-semibold text-[#059669] dark:text-emerald-300">
          Paid
        </span>
      );
    case 'verification_pending':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-700 px-2.5 py-0.5 text-xs font-semibold text-[#B45309] dark:text-amber-300">
          Verification Pending{paymentMode ? ` (${paymentMode.toUpperCase()})` : ''}
        </span>
      );
    case 'partial':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/70 px-2.5 py-0.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
          Partial
        </span>
      );
    case 'unpaid':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1F2] dark:bg-rose-950/60 border border-[#FECDD3] dark:border-rose-800/70 px-2.5 py-0.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300">
          Unpaid
        </span>
      );
  }
}
