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
          'inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5E454C] dark:text-rose-200/75',
          className
        )}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#98737D] dark:bg-rose-300/60 shrink-0" />
        UPI / Cash
      </span>
    );
  }

  if (mode === 'upi') {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1.5 text-[11px] font-semibold font-mono-num text-[#BE123C] dark:text-[#FDA4AF]',
          className
        )}
      >
        <Smartphone className="h-3 w-3 shrink-0" />
        UPI{utrLast4 ? ` · ${utrLast4}` : ''}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#B45309] dark:text-amber-300',
        className
      )}
    >
      <Banknote className="h-3 w-3 shrink-0" />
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
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] dark:text-emerald-400">
          <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] shrink-0" />
          Paid
        </span>
      );
    case 'verification_pending':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
          Verification Pending{paymentMode ? ` (${paymentMode.toUpperCase()})` : ''}
        </span>
      );
    case 'partial':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
          Partial
        </span>
      );
    case 'unpaid':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-400">
          <span className="h-1.5 w-1.5 rounded-full bg-[#E11D48] shrink-0" />
          Unpaid
        </span>
      );
  }
}
