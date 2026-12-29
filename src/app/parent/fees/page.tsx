'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Banknote,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileDown,
  Layers,
  Smartphone,
  Upload,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { UnlinkedParentConnectCard } from '@/components/parent/UnlinkedParentConnectCard';
import { useTheme } from '@/components/providers/ThemeProvider';
import { ClickSpark, Magnet, TiltedCard } from '@/components/reactbits';
import { FeeStatusBadge, PaymentModeBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useClassora } from '@/lib/data-provider';
import {
  downloadFeeReceiptPDF,
  downloadInstallmentReceiptPDF,
} from '@/lib/pdf-generator';
import {
  buildUpiPayLink,
  formatBillingMonthLabel,
  formatINR,
  formatUnpaidMonthsFormula,
  getCurrentBillingMonth,
  UnpaidMonthItem,
} from '@/lib/upi';
import { Fee, FeeInstallment } from '@/types/database';
import { sanitizeSafeUrl } from '@/lib/sanitize';

export default function ParentFeesPage() {
  const { theme } = useTheme();
  const {
    activeTuition,
    activeChild,
    fees,
    feePlans,
    feeInstallments,
    getStudentArrearsBreakdown,
    submitParentFeeReport,
    submitParentInstallmentReport,
    uploadMediaFile,
  } = useClassora();

  const [payModalFee, setPayModalFee] = useState<Fee | null>(null);
  const [payModalInstallment, setPayModalInstallment] = useState<FeeInstallment | null>(null);
  const [payTab, setPayTab] = useState<'upi' | 'cash'>('upi');
  const [utrLast4, setUtrLast4] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isTuitionPaused = Boolean(activeTuition && !activeTuition.is_active);

  const childFees = useMemo(() => {
    if (!activeChild) return [];
    return fees
      .filter((f) => f.student_id === activeChild.id)
      .sort((a, b) => b.billing_month.localeCompare(a.billing_month));
  }, [activeChild, fees]);

  const childPlans = useMemo(() => {
    if (!activeChild) return [];
    return feePlans.filter((p) => p.student_id === activeChild.id);
  }, [activeChild, feePlans]);

  const childInstallments = useMemo(() => {
    if (!activeChild) return [];
    return feeInstallments
      .filter((fi) => fi.student_id === activeChild.id)
      .sort((a, b) => a.installment_no - b.installment_no);
  }, [activeChild, feeInstallments]);

  const currentMonth = childFees[0]?.billing_month || getCurrentBillingMonth();
  const childArrearsBreakdown = useMemo(() => {
    if (!activeChild) return null;
    return getStudentArrearsBreakdown(activeChild.id, currentMonth);
  }, [activeChild, getStudentArrearsBreakdown, currentMonth]);

  const allChildUnpaidItems: UnpaidMonthItem[] = useMemo(() => {
    return childFees
      .filter((f) => f.status !== 'paid')
      .map((f) => ({
        feeId: f.id,
        billingMonth: f.billing_month,
        monthLabel: formatBillingMonthLabel(f.billing_month),
        balance: Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
      }))
      .filter((item) => item.balance > 0)
      .sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));
  }, [childFees]);

  const openPayModal = (fee: Fee) => {
    if (isTuitionPaused) {
      toast.error('New fee submissions are paused while this class is suspended. Past PDF receipts remain downloadable.');
      return;
    }
    setPayModalInstallment(null);
    setPayModalFee(fee);
    setPayTab(activeTuition?.accepts_upi ? 'upi' : 'cash');
    setUtrLast4('');
    setPaymentNote('');
    setProofUrl(null);
  };

  const openInstallmentPayModal = (inst: FeeInstallment) => {
    if (isTuitionPaused) {
      toast.error('New fee submissions are paused while this class is suspended. Past PDF receipts remain downloadable.');
      return;
    }
    setPayModalFee(null);
    setPayModalInstallment(inst);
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
    if (!payModalFee && !payModalInstallment) return;
    setSubmitting(true);
    if (payModalInstallment) {
      await submitParentInstallmentReport({
        installmentId: payModalInstallment.id,
        paymentMode: payTab,
        utrLast4: payTab === 'upi' ? utrLast4 : undefined,
        paymentNote:
          paymentNote.trim() ||
          (payTab === 'cash'
            ? `Cash paid for ${payModalInstallment.title}`
            : `UPI sent for ${payModalInstallment.title}`),
        paymentProofUrl: payTab === 'upi' ? proofUrl : null,
      });
      setSubmitting(false);
      toast.success(`Submitted ${payTab.toUpperCase()} confirmation for ${payModalInstallment.title}!`);
      setPayModalInstallment(null);
      return;
    }

    if (payModalFee) {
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
    }
  };

  const remainingForModal = payModalInstallment
    ? Math.max(0, Number(payModalInstallment.amount_due) - Number(payModalInstallment.amount_paid))
    : payModalFee
      ? Math.max(0, Number(payModalFee.amount_due) - Number(payModalFee.amount_paid))
      : 0;

  const upiDeepLink =
    (payModalFee || payModalInstallment) && activeTuition?.upi_id
      ? buildUpiPayLink({
          upiId: activeTuition.upi_id,
          payeeName: activeTuition.upi_payee_name || activeTuition.name,
          amount:
            remainingForModal ||
            payModalInstallment?.amount_due ||
            payModalFee?.amount_due ||
            0,
          note: payModalInstallment
            ? `${activeChild?.full_name ?? 'Fee'} ${payModalInstallment.title}`
            : `${activeChild?.full_name ?? 'Fee'} ${payModalFee?.billing_month ?? ''}`,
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

        {activeChild && (allChildUnpaidItems.length > 0 || (childArrearsBreakdown && childArrearsBreakdown.totalDueWithArrears > 0)) && (
          <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800/60 bg-[#F0F9FF]/70 dark:bg-sky-950/35 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-300">
                Pending Months Summary
              </p>
              <p className="text-sm font-semibold text-[#09090B] dark:text-white font-mono-num mt-0.5">
                {allChildUnpaidItems.length > 0
                  ? formatUnpaidMonthsFormula(allChildUnpaidItems)
                  : `Total Due ${formatINR(childArrearsBreakdown?.totalDueWithArrears ?? 0)}`}
              </p>
            </div>
          </div>
        )}

        {!activeChild ? (
          <UnlinkedParentConnectCard />
        ) : childFees.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
            No fee invoices generated yet for {activeChild.full_name}.
          </div>
        ) : (
          <div className="space-y-3">
            {childFees.map((fee) => {
              const breakdown = getStudentArrearsBreakdown(activeChild.id, fee.billing_month);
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
                      {fee.status === 'paid' && (
                        <span className="rounded-lg bg-[#ECFDF5] dark:bg-emerald-950/50 border border-[#A7F3D0] dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold text-[#059669] dark:text-emerald-300">
                          Paid for {formatBillingMonthLabel(fee.billing_month)}
                        </span>
                      )}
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
                          {breakdown.previousUnpaidItems.length > 0
                            ? ` (Also pending: ${breakdown.previousUnpaidItems
                                .map((u) => `${u.monthLabel} ${formatINR(u.balance)}`)
                                .join(', ')})`
                            : ''}
                        </span>
                      )}
                      {fee.receipt_number && (
                        <span className="font-mono-num">Receipt #{fee.receipt_number}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {fee.status !== 'paid' && fee.status !== 'verification_pending' && !isTuitionPaused && (
                      <Magnet>
                        <button
                          type="button"
                          onClick={() => openPayModal(fee)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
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
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300 cursor-pointer"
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

        {/* Course Packages & Installment Plans */}
        {activeChild && childPlans.length > 0 && (
          <div className="space-y-4 pt-2">
            <h2 className="text-lg font-bold text-[#09090B] dark:text-white flex items-center gap-2">
              <Layers className="h-5 w-5 text-[#1D4ED8]" /> Course Package &amp; Installment Plans
            </h2>
            {childPlans.map((plan) => {
              const planInst = childInstallments.filter((fi) => fi.plan_id === plan.id);
              const netPkg = Math.max(0, Number(plan.total_amount) - Number(plan.discount_amount || 0));
              const paidPkg = planInst.reduce((s, i) => s + Number(i.amount_paid || 0), 0);
              return (
                <div
                  key={plan.id}
                  className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 space-y-3 shadow-editorial"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 dark:border-white/[0.06] pb-3">
                    <div>
                      <h3 className="font-bold text-base">{plan.plan_name}</h3>
                      <p className="text-xs font-mono-num text-[#52525B]">
                        Net Package: {formatINR(netPkg)} · Paid: {formatINR(paidPkg)} · Remaining:{' '}
                        <strong className="text-[#BE123C]">{formatINR(Math.max(0, netPkg - paidPkg))}</strong>
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    {planInst.map((inst) => (
                      <div
                        key={inst.id}
                        className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm">
                              #{inst.installment_no} · {inst.title}
                            </span>
                            <FeeStatusBadge status={inst.status} paymentMode={inst.payment_mode} />
                            {inst.payment_mode && (
                              <PaymentModeBadge mode={inst.payment_mode} utrLast4={inst.utr_last4} />
                            )}
                          </div>
                          <p className="text-xs font-mono-num text-[#52525B]">
                            Due {inst.due_date} · {formatINR(inst.amount_due)} (Paid {formatINR(inst.amount_paid)})
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {inst.status !== 'paid' && inst.status !== 'verification_pending' && !isTuitionPaused && (
                            <button
                              type="button"
                              onClick={() => openInstallmentPayModal(inst)}
                              className="rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                            >
                              Pay / Report Installment
                            </button>
                          )}
                          {inst.amount_paid > 0 && activeTuition && (
                            <button
                              type="button"
                              onClick={() => {
                                const file = downloadInstallmentReceiptPDF({
                                  tuition: activeTuition,
                                  student: activeChild,
                                  plan,
                                  installment: inst,
                                  planInstallments: planInst,
                                });
                                toast.success(`Downloaded ${file}`);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs font-semibold text-[#1D4ED8] cursor-pointer"
                            >
                              <FileDown className="h-3.5 w-3.5" /> Receipt PDF
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(payModalFee || payModalInstallment)}
        onClose={() => {
          setPayModalFee(null);
          setPayModalInstallment(null);
        }}
        title={`Pay / Report Fee — ${activeChild?.full_name ?? ''}`}
        subtitle={
          payModalInstallment
            ? `${payModalInstallment.title} (Due ${payModalInstallment.due_date}) · Amount Due: ${formatINR(remainingForModal)}`
            : payModalFee
              ? `${formatBillingMonthLabel(payModalFee.billing_month)} · Amount Due: ${formatINR(remainingForModal)}`
              : undefined
        }
        maxWidthClass="max-w-lg"
      >
        {(payModalFee || payModalInstallment) && activeTuition && (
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
                <TiltedCard
                  containerWidth="100%"
                  containerHeight={228}
                  imageWidth="100%"
                  imageHeight={228}
                  flipOnClick={true}
                  gyroscope={true}
                  radius={20}
                  glare={theme === 'dark' ? 0.25 : 0.18}
                  backContent={
                    <div className="h-full w-full bg-[#121215] border border-zinc-800 text-white p-5 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                          UPI &amp; Cash Instructions
                        </span>
                        <span className="text-[10px] text-sky-200/80 font-medium">
                          Tap card to flip back ↻
                        </span>
                      </div>

                      <div className="space-y-2 text-xs text-sky-100">
                        <p>
                          <strong>Direct Bank UPI:</strong> Zero surcharge. Copy the UPI ID below and pay{' '}
                          <span className="font-mono-num font-bold text-white">
                            {formatINR(remainingForModal)}
                          </span>{' '}
                          from GPay, PhonePe, or Paytm.
                        </p>
                        {activeTuition.upi_id && (
                          <div className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2">
                            <code className="font-mono-num text-xs">{activeTuition.upi_id}</code>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigator.clipboard?.writeText(activeTuition.upi_id);
                                toast.success('UPI ID copied!');
                              }}
                              className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] cursor-pointer"
                            >
                              Copy ID
                            </button>
                          </div>
                        )}
                        <p className="text-sky-200/90">
                          <strong>Prefer Cash?</strong> Switch to the &ldquo;Paid in Cash&rdquo; tab after handing cash at class.
                        </p>
                      </div>
                    </div>
                  }
                >
                  <div className="h-full w-full bg-[#09090B] border border-zinc-800 text-white p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between text-[10px] text-sky-200">
                      <span className="font-semibold uppercase tracking-wider text-sky-300">
                        Scan &amp; Pay Directly (0% Fee)
                      </span>
                      <span className="text-[10px] text-sky-200/80 font-medium">
                        Tap card to flip ↻
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="rounded-2xl bg-white p-2.5 shadow-lg shrink-0">
                        {upiDeepLink ? (
                          <QRCodeSVG value={upiDeepLink} size={116} />
                        ) : sanitizeSafeUrl(activeTuition.upi_qr_url, { allowDataImage: true, allowRelative: true }) ? (
                          <img
                            src={sanitizeSafeUrl(activeTuition.upi_qr_url, { allowDataImage: true, allowRelative: true })}
                            alt="Tuition UPI QR"
                            loading="lazy"
                            decoding="async"
                            className="h-28 w-28 object-contain"
                          />
                        ) : (
                          <div className="h-28 w-28 flex items-center justify-center text-xs text-zinc-500 text-center">
                            Ask tutor to set UPI ID
                          </div>
                        )}
                      </div>

                      <div className="flex-1 space-y-2 min-w-0">
                        <p className="font-mono-num text-2xl font-bold">
                          {formatINR(remainingForModal)}
                        </p>
                        {activeTuition.upi_id && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <code className="rounded-lg bg-white/10 px-2 py-1 text-[11px] font-mono-num text-sky-100 truncate max-w-[165px]">
                              {activeTuition.upi_id}
                            </code>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigator.clipboard?.writeText(activeTuition.upi_id);
                                toast.success('UPI ID copied!');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-white text-[#09090B] px-2 py-1 text-[10px] font-semibold cursor-pointer"
                            >
                              <Copy className="h-3 w-3" /> Copy
                            </button>
                          </div>
                        )}
                        {upiDeepLink && (
                          <a
                            href={upiDeepLink}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-3 py-1.5 text-[11px] font-semibold shadow-sm"
                          >
                            <ExternalLink className="h-3 w-3" />
                            GPay / PhonePe
                          </a>
                        )}
                      </div>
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
                  <ClickSpark shape="star" sparkColor={['#059669', '#34D399']} sparkCount={10}>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#059669] hover:bg-emerald-700 py-3 text-sm font-semibold text-white shadow-sm cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      I Have Paid via UPI
                    </button>
                  </ClickSpark>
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
