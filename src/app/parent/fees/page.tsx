'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Banknote, CheckCircle2, Copy, ExternalLink, FileDown, Smartphone, Upload } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { Magnet, TiltedCard } from '@/components/reactbits';
import { FeeStatusBadge, PaymentModeBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useClassora } from '@/lib/data-provider';
import { downloadFeeReceiptPDF } from '@/lib/pdf-generator';
import { buildUpiPayLink, formatBillingMonthLabel, formatINR } from '@/lib/upi';
import { Fee } from '@/types/database';

export default function ParentFeesPage() {
  const { activeTuition, activeChild, fees, submitParentFeeReport, uploadMediaFile } =
    useClassora();

  const [payModalFee, setPayModalFee] = useState<Fee | null>(null);
  const [payTab, setPayTab] = useState<'upi' | 'cash'>('upi');
  const [utrLast4, setUtrLast4] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const childFees = useMemo(() => {
    if (!activeChild) return [];
    return fees
      .filter((f) => f.student_id === activeChild.id)
      .sort((a, b) => b.billing_month.localeCompare(a.billing_month));
  }, [activeChild, fees]);

  const openPayModal = (fee: Fee) => {
    setPayModalFee(fee);
    setPayTab(activeTuition?.accepts_upi ? 'upi' : 'cash');
    setUtrLast4('');
    setPaymentNote('');
    setProofUrl(null);
  };

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadMediaFile(file, 'homework-media');
    if (url) {
      setProofUrl(url);
      toast.success('Payment screenshot attached!');
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalFee) return;
    setSubmitting(true);
    await submitParentFeeReport({
      feeId: payModalFee.id,
      paymentMode: payTab,
      utrLast4: payTab === 'upi' ? utrLast4 : undefined,
      paymentNote:
        paymentNote.trim() ||
        (payTab === 'cash'
          ? `Cash paid for ${activeChild?.full_name ?? 'student'}`
          : 'UPI transfer sent'),
      paymentProofUrl: payTab === 'upi' ? proofUrl : null,
    });
    setSubmitting(false);
    toast.success(`Submitted ${payTab.toUpperCase()} confirmation! Status is now Verification Pending.`);
    setPayModalFee(null);
  };

  const remainingForModal = payModalFee
    ? Math.max(0, Number(payModalFee.amount_due) - Number(payModalFee.amount_paid))
    : 0;

  const upiDeepLink =
    payModalFee && activeTuition?.upi_id
      ? buildUpiPayLink({
          upiId: activeTuition.upi_id,
          payeeName: activeTuition.upi_payee_name || activeTuition.name,
          amount: remainingForModal || payModalFee.amount_due,
          note: `${activeChild?.full_name ?? 'Fee'} ${payModalFee.billing_month}`,
        })
      : '';

  return (
    <DashboardShell role="parent">
      <div className="space-y-6">
        <SiblingSwitcher />

        <div>
          <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
            Fee Ledger &amp; UPI / Cash Payments
          </h1>
          <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
            Zero convenience fees. Pay directly to your tutor via UPI QR or report a Cash handover, and download receipts anytime.
          </p>
        </div>

        {!activeChild ? (
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
            Select a child above to view fee invoices.
          </div>
        ) : childFees.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
            No fee invoices generated yet for {activeChild.full_name}.
          </div>
        ) : (
          <div className="space-y-3">
            {childFees.map((fee) => {
              const balance = Math.max(0, Number(fee.amount_due) - Number(fee.amount_paid));
              return (
                <div
                  key={fee.id}
                  className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-editorial"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                        {formatBillingMonthLabel(fee.billing_month)}
                      </h3>
                      <FeeStatusBadge status={fee.status} paymentMode={fee.payment_mode} />
                      {fee.payment_mode && (
                        <PaymentModeBadge mode={fee.payment_mode} utrLast4={fee.utr_last4} />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#52525B] dark:text-zinc-400">
                      <span className="font-mono-num">
                        Total Due:{' '}
                        <strong className="text-[#09090B] dark:text-zinc-200">
                          {formatINR(fee.amount_due)}
                        </strong>
                      </span>
                      <span className="font-mono-num">
                        Paid: <strong className="text-[#059669]">{formatINR(fee.amount_paid)}</strong>
                      </span>
                      {balance > 0 && (
                        <span className="font-mono-num text-[#BE123C] font-semibold">
                          Balance: {formatINR(balance)}
                        </span>
                      )}
                      {fee.receipt_number && (
                        <span className="font-mono-num">Receipt #{fee.receipt_number}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {fee.status !== 'paid' && fee.status !== 'verification_pending' && (
                      <Magnet>
                        <button
                          type="button"
                          onClick={() => openPayModal(fee)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
                        >
                          Pay / Report Fee
                        </button>
                      </Magnet>
                    )}

                    {fee.amount_paid > 0 && activeTuition && (
                      <button
                        type="button"
                        onClick={() => {
                          const f = downloadFeeReceiptPDF({
                            tuition: activeTuition,
                            student: activeChild,
                            fee,
                          });
                          toast.success(`Downloaded ${f}`);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-3.5 py-2 text-xs font-semibold text-[#0369A1] dark:text-sky-300 cursor-pointer"
                      >
                        <FileDown className="h-4 w-4" />
                        PDF Receipt
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(payModalFee)}
        onClose={() => setPayModalFee(null)}
        title={`Pay / Report Fee — ${activeChild?.full_name ?? ''}`}
        subtitle={
          payModalFee
            ? `${formatBillingMonthLabel(payModalFee.billing_month)} · Amount Due: ${formatINR(remainingForModal)}`
            : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {payModalFee && activeTuition && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => setPayTab('upi')}
                className={`relative inline-flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  payTab === 'upi' ? 'text-white' : 'text-[#52525B] dark:text-zinc-300'
                }`}
              >
                {payTab === 'upi' && (
                  <motion.span
                    layoutId="parentPayTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6]"
                  />
                )}
                <Smartphone className="h-4 w-4 relative z-10" />
                <span className="relative z-10">Pay via UPI</span>
              </button>

              <button
                type="button"
                onClick={() => setPayTab('cash')}
                className={`relative inline-flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  payTab === 'cash' ? 'text-white' : 'text-[#52525B] dark:text-zinc-300'
                }`}
              >
                {payTab === 'cash' && (
                  <motion.span
                    layoutId="parentPayTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-[#B45309]"
                  />
                )}
                <Banknote className="h-4 w-4 relative z-10" />
                <span className="relative z-10">Paid in Cash</span>
              </button>
            </div>

            {payTab === 'upi' ? (
              <form onSubmit={handleReportSubmit} className="space-y-4">
                <TiltedCard className="bg-[#09090B] border border-zinc-800 text-white p-5">
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="rounded-2xl bg-white p-3 shadow-lg shrink-0">
                      {upiDeepLink ? (
                        <QRCodeSVG value={upiDeepLink} size={136} />
                      ) : activeTuition.upi_qr_url ? (
                        <img
                          src={activeTuition.upi_qr_url}
                          alt="Tuition UPI QR"
                          className="h-32 w-32 object-contain"
                        />
                      ) : (
                        <div className="h-32 w-32 flex items-center justify-center text-xs text-zinc-500 text-center">
                          Ask tutor to set UPI ID
                        </div>
                      )}
                    </div>

                    <div className="flex-1 space-y-2 text-center sm:text-left">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#60A5FA]">
                        Scan &amp; Pay Directly (0% Fee)
                      </p>
                      <p className="font-mono-num text-2xl font-bold">
                        {formatINR(remainingForModal)}
                      </p>
                      {activeTuition.upi_id && (
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <code className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-mono-num text-zinc-200">
                            {activeTuition.upi_id}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(activeTuition.upi_id);
                              toast.success('UPI ID copied!');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-white text-[#09090B] px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                        </div>
                      )}
                      {upiDeepLink && (
                        <a
                          href={upiDeepLink}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-3.5 py-2 text-xs font-semibold shadow-sm"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open GPay / PhonePe / Paytm
                        </a>
                      )}
                    </div>
                  </div>
                </TiltedCard>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      UTR Last 4 Digits (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={8}
                      value={utrLast4}
                      onChange={(e) => setUtrLast4(e.target.value)}
                      placeholder="e.g., 4419"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Screenshot (Optional)</label>
                    <label className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs font-semibold cursor-pointer">
                      <Upload className="h-4 w-4 text-[#1D4ED8]" />
                      <span>{proofUrl ? 'Screenshot Ready ✓' : 'Attach Proof'}</span>
                      <input type="file" accept="image/*" onChange={handleProofUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Note for Tutor (Optional)</label>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="e.g., Paid from father's PhonePe"
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
                  />
                </div>

                <Magnet className="w-full">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#059669] hover:bg-emerald-700 py-3 text-sm font-semibold text-white shadow-sm cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    I Have Paid via UPI
                  </button>
                </Magnet>
              </form>
            ) : (
              <form onSubmit={handleReportSubmit} className="space-y-4">
                <div className="rounded-2xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 p-4 text-xs text-[#B45309] dark:text-amber-200 space-y-1">
                  <p className="font-semibold text-sm">Report Direct Cash Handover</p>
                  <p>
                    Handed cash directly to your teacher at class or pickup? Submit this quick
                    confirmation so your tutor marks it Paid and generates your PDF receipt.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Cash Handover Note (Optional)</label>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder={`e.g., Gave ${formatINR(remainingForModal)} cash to Ma'am today`}
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#B45309] hover:bg-amber-800 py-3 text-sm font-semibold text-white shadow-sm cursor-pointer"
                >
                  <Banknote className="h-4 w-4" />
                  I Paid in Cash
                </button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
