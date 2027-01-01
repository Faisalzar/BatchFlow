'use client';

import React, { useState } from 'react';
import { Lock, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/Modal';

interface CorrectionRequestModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  summaryText: string;
  children?: React.ReactNode;
  submitLabel?: string;
  onSubmitReason: (reason: string) => Promise<{ ok: boolean; error?: string }>;
}

export function CorrectionRequestModal({
  open,
  onClose,
  title,
  subtitle,
  summaryText,
  children,
  submitLabel = 'Send Request to Super Admin',
  onSubmitReason,
}: CorrectionRequestModalProps) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = reason.trim();
    if (clean.length < 5) {
      toast.error('Please enter a clear reason (at least 5 characters).');
      return;
    }
    setSubmitting(true);
    const res = await onSubmitReason(clean);
    setSubmitting(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not submit request.');
      return;
    }
    toast.success('Correction request sent to Super Admin!');
    setReason('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={title}
      subtitle={
        subtitle ||
        'Write-once anti-corruption lock is active. Only Super Admin can unlock or edit saved records.'
      }
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 p-3 text-xs text-[#92400E] dark:text-amber-200 flex items-start gap-2">
          <Lock className="h-4 w-4 shrink-0 mt-0.5 text-[#B45309] dark:text-amber-400" />
          <p className="font-medium leading-relaxed">{summaryText}</p>
        </div>

        {children}

        <div>
          <label className="block text-xs font-semibold text-[#1B0D11] dark:text-rose-100 mb-1">
            Reason for Admin Review *
          </label>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain clearly why this locked record needs an Admin edit or reopen..."
            className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold text-[#1B0D11] dark:text-rose-100 hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] hover:bg-amber-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? 'Sending...' : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
